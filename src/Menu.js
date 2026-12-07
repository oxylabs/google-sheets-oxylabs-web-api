// The Oxylabs menu, the API key sidebar and the menu actions.

function onOpen() {
  const ui = SpreadsheetApp.getUi();
  // An add-on may only add a submenu to Extensions; the template gets its own top-level menu.
  (OXY_ADDON ? ui.createAddonMenu() : ui.createMenu('Oxylabs'))
    .addItem('Set API key', 'oxyMenuSetKey')
    .addSeparator()
    .addItem('Check Google ranks for selected rows', 'oxyMenuRanks')
    .addItem('Fetch pages for selected URLs', 'oxyMenuPages')
    .addSeparator()
    .addItem('Refresh selected formulas', 'oxyMenuRefresh')
    .addItem('Freeze selected results as values', 'oxyMenuFreeze')
    .addSeparator()
    .addItem('Help', 'oxyMenuHelp')
    .addToUi();
}

function onInstall(e) {
  onOpen(e);
}

// ---- API key ------------------------------------------------------------------------------
// The key lives in the user's own properties: never in a cell, never logged, never sent back
// to the sidebar.

function oxyMenuSetKey() {
  const html = HtmlService.createHtmlOutputFromFile('Sidebar').setTitle('Oxylabs Web API');
  SpreadsheetApp.getUi().showSidebar(html);
}

/** For the sidebar: whether a key is saved, without the key itself. */
function oxyKeyState() {
  return { hasKey: Boolean(oxyApiKey_()), version: OXY_VERSION, menu: OXY_MENU };
}

function oxySaveKey(key) {
  const value = String(key || '').trim();
  if (!value || /\s/.test(value)) throw new Error('That does not look like an API key.');
  PropertiesService.getUserProperties().setProperty(OXY_KEY_PROPERTY, value);
  oxyRerunFailedFormulas_();
  return oxyKeyState();
}

/**
 * Formulas only recalculate when an argument changes, so ones that failed before a key was
 * saved (in a fresh copy of the template, say) would keep their error. Re-enter those.
 */
function oxyRerunFailedFormulas_() {
  const cells = [];
  SpreadsheetApp.getActive()
    .getSheets()
    .forEach((sheet) => {
      const range = sheet.getDataRange();
      const formulas = range.getFormulas();
      const shown = range.getDisplayValues();
      formulas.forEach((row, r) =>
        row.forEach((formula, c) => {
          if (/OXY_/i.test(formula) && /^#/.test(shown[r][c])) {
            cells.push({ cell: range.getCell(r + 1, c + 1), formula });
          }
        }),
      );
    });
  oxyReenter_(cells);
}

/** Clears and re-enters formulas, which makes Sheets run them again. */
function oxyReenter_(cells) {
  if (!cells.length) return;
  cells.forEach(({ cell }) => cell.setValue(''));
  SpreadsheetApp.flush();
  cells.forEach(({ cell, formula }) => cell.setFormula(formula));
}

function oxyRemoveKey() {
  PropertiesService.getUserProperties().deleteProperty(OXY_KEY_PROPERTY);
  return oxyKeyState();
}

/** Runs one small search (one request on the account) to prove the key works. */
function oxyTestKey() {
  try {
    oxyCall_('post', '/v1/search', { query: 'oxylabs', max_results: 1 }, OXY_FORMULA_TIMEOUT_SECONDS);
    return 'The key works.';
  } catch (e) {
    if (e instanceof OxyError) throw new Error(e.message);
    throw e;
  }
}

// ---- Google ranks -------------------------------------------------------------------------

function oxyMenuRanks() {
  oxyAction_('Check Google ranks', (ui) => {
    const range = oxySelectedRows_(3);
    const rows = range.getDisplayValues().map((v) => {
      const keyword = v[0].trim();
      if (!keyword || /^domain$/i.test(v[1].trim())) return { skip: true }; // empty or header
      const domain = oxyDomain_(v[1]);
      if (!domain) return { error: `"${v[1]}" is not a domain.` };
      try {
        return { keyword, domain, country: oxyCountry_(v[2]) };
      } catch (e) {
        return { error: e.message };
      }
    });
    const work = rows.filter((r) => r.keyword);
    if (!work.length) {
      ui.alert(
        'Check Google ranks',
        'Select the rows to check. From the first selected column: keyword, domain and ' +
          '(optionally) a two-letter country. Position, ranking URL and time go into the next ' +
          '3 columns.',
        ui.ButtonSet.OK,
      );
      return;
    }
    const answer = ui.alert(
      'Check Google ranks',
      `This runs ${work.length} Google search${work.length === 1 ? '' : 'es'} on your Oxylabs ` +
        'account and can take a few minutes. Continue?',
      ui.ButtonSet.YES_NO,
    );
    if (answer !== ui.Button.YES) return;
    SpreadsheetApp.getActive().toast(`Checking ${work.length} keyword(s). This can take a few minutes.`);

    const results = oxyRunJobs_(
      work.map((r) => oxyRankJob_(r.keyword, r.country)),
      Date.now() + OXY_ACTION_BUDGET_MS,
    );
    const now = new Date();
    let next = 0;
    let pending = 0;
    const output = rows.map((row) => {
      if (row.skip) return ['', '', ''];
      if (row.error) return [`Error: ${row.error}`, '', ''];
      const result = results[next++];
      if (result.state === 'pending') {
        pending++;
        return ['Still running: run this again to collect it', '', ''];
      }
      if (result.state === 'failed') return [`Error: ${result.error}`, '', now];
      try {
        const rank = oxyRankOf_(result.data, row.domain);
        return rank ? [rank.position, rank.url, now] : ['Not on page 1', '', now];
      } catch (e) {
        return [`Error: ${e.message}`, '', now];
      }
    });
    range.offset(0, 3).setValues(output);
    // Without a format a new sheet shows the date only.
    range.offset(0, 5, output.length, 1).setNumberFormat('yyyy-mm-dd hh:mm');
    SpreadsheetApp.getActive().toast(
      pending ? `${pending} still running. Run the action again to collect them.` : 'Done.',
    );
  });
}

/**
 * The selected rows, `width` columns wide from the first selected column, and no further
 * down than the sheet's data, so selecting a whole column works.
 */
function oxySelectedRows_(width) {
  const selection = SpreadsheetApp.getActiveRange();
  const sheet = selection.getSheet();
  const top = selection.getRow();
  const bottom = Math.min(selection.getLastRow(), Math.max(sheet.getLastRow(), top));
  return sheet.getRange(top, selection.getColumn(), bottom - top + 1, width);
}

// ---- Pages --------------------------------------------------------------------------------

function oxyMenuPages() {
  oxyAction_('Fetch pages', (ui) => {
    const range = oxySelectedRows_(1);
    const rows = range.getDisplayValues().map(([value]) => {
      if (/^url$/i.test(value.trim())) return { skip: true }; // header
      try {
        const url = oxyUrl_(value);
        return url ? { url } : { skip: true };
      } catch (e) {
        return { error: e.message };
      }
    });
    const work = rows.filter((r) => r.url);
    if (!work.length) {
      ui.alert(
        'Fetch pages',
        'Select cells with URLs. Each page goes into the cell to its right, as Markdown.',
        ui.ButtonSet.OK,
      );
      return;
    }
    const countryAnswer = ui.prompt(
      'Fetch pages',
      `${work.length} page(s). Fetch them from which country? Two letters, such as DE, or leave empty.`,
      ui.ButtonSet.OK_CANCEL,
    );
    if (countryAnswer.getSelectedButton() !== ui.Button.OK) return;
    const country = oxyCountry_(countryAnswer.getResponseText());
    const render =
      ui.alert(
        'Fetch pages',
        'Run each page\'s JavaScript first? Only needed for pages that come back empty; it is slower.',
        ui.ButtonSet.YES_NO,
      ) === ui.Button.YES;
    SpreadsheetApp.getActive().toast(`Fetching ${work.length} page(s).`);

    const jobs = work.map((r) => {
      const body = { url: r.url, output: ['markdown'] };
      if (country) body.location = country;
      if (render) body.run_js = true;
      return { path: '/v1/scrape', body, queue: false };
    });
    const results = oxyRunJobs_(jobs, Date.now() + OXY_ACTION_BUDGET_MS);
    let next = 0;
    let pending = 0;
    const output = rows.map((row) => {
      if (row.skip) return [''];
      if (row.error) return [`Error: ${row.error}`];
      const result = results[next++];
      if (result.state === 'pending') {
        pending++;
        return ['Still running: run this again to collect it'];
      }
      if (result.state === 'failed') return [`Error: ${result.error}`];
      const page = oxyPageResult_(result.data);
      if (page.siteStatus >= 400) return [`Error: the site answered HTTP ${page.siteStatus}.`];
      return [oxyFitCell_(page.markdown) || 'Error: the page came back empty.'];
    });
    range.offset(0, 1).setValues(output);
    SpreadsheetApp.getActive().toast(
      pending ? `${pending} still running. Run the action again to collect them.` : 'Done.',
    );
  });
}

// ---- Formulas -----------------------------------------------------------------------------

/** Forgets cached results and re-enters the selected formulas, so they run again. */
function oxyMenuRefresh() {
  oxyAction_('Refresh formulas', (ui) => {
    const range = SpreadsheetApp.getActiveRange();
    const formulas = range.getFormulas();
    const cells = [];
    formulas.forEach((row, r) =>
      row.forEach((formula, c) => {
        if (formula) cells.push({ cell: range.getCell(r + 1, c + 1), formula });
      }),
    );
    if (!cells.length) {
      ui.alert('Refresh formulas', 'There are no formulas in the selection.', ui.ButtonSet.OK);
      return;
    }
    oxyCacheClear_();
    oxyReenter_(cells);
    SpreadsheetApp.getActive().toast(`Refreshing ${cells.length} formula(s).`);
  });
}

/** Replaces formulas with their current results, so they never run (or spend) again. */
function oxyMenuFreeze() {
  oxyAction_('Freeze results', (ui) => {
    const range = SpreadsheetApp.getActiveRange();
    const answer = ui.alert(
      'Freeze results',
      'Replace the selected formulas with their current values? Select the whole result ' +
        '(the formula cell and the rows it filled), or only the first cell is kept.',
      ui.ButtonSet.OK_CANCEL,
    );
    if (answer !== ui.Button.OK) return;
    range.setValues(range.getValues());
  });
}

function oxyMenuHelp() {
  const ui = SpreadsheetApp.getUi();
  ui.alert(
    'Oxylabs Web API',
    'Formulas: =OXY_SEARCH(query, country), =OXY_RELATED(query, country), ' +
      '=OXY_PAGE(url, country). Results are cached for 6 hours.\n\n' +
      'Menu: Check Google ranks (keyword, domain, country rows) and Fetch pages (a column of URLs).\n\n' +
      `Version ${OXY_VERSION}. Docs: ${OXY_DOCS_URL}`,
    ui.ButtonSet.OK,
  );
}

/** Runs a menu action; an OxyError becomes a dialog instead of a stack trace. */
function oxyAction_(title, body) {
  const ui = SpreadsheetApp.getUi();
  try {
    body(ui);
  } catch (e) {
    if (!(e instanceof OxyError)) throw e;
    ui.alert(title, e.message, ui.ButtonSet.OK);
  }
}
