// Custom functions. Each one must answer within 30 s, so only fast endpoints live here;
// Google ranks and pages that need JavaScript are menu actions (Menu.js).

/**
 * Searches the web as seen from a country. Lists position, title, URL and snippet, one row per result.
 *
 * @param {string} query What to search for.
 * @param {string} country Optional. Two-letter country code, such as "DE" or "US".
 * @param {number} max_results Optional. How many results, 1 to 20. Default 10.
 * @param {boolean} headers Optional. Add a header row. Default TRUE.
 * @return One row per result.
 * @customfunction
 */
function OXY_SEARCH(query, country, max_results, headers) {
  return oxyFormula_(() => {
    const q = oxyText_(query, 'query');
    if (!q) return '';
    const max = oxyMaxResults_(max_results);
    const { results } = oxySearch_(q, oxyCountry_(country), max);
    const rows = results.map((r) => [r.position, r.title, r.url, r.snippet]);
    if (headers !== false) rows.unshift(['Position', 'Title', 'URL', 'Snippet']);
    return rows.length ? rows : 'No results';
  });
}

/**
 * Lists the searches related to a query, as seen from a country: one per row.
 *
 * @param {string} query What to search for.
 * @param {string} country Optional. Two-letter country code, such as "DE" or "US".
 * @return One related search per row.
 * @customfunction
 */
function OXY_RELATED(query, country) {
  return oxyFormula_(() => {
    const q = oxyText_(query, 'query');
    if (!q) return '';
    // Same request as OXY_SEARCH's default, so the two share one cached result.
    const { related } = oxySearch_(q, oxyCountry_(country), 10);
    return related.length ? related.map((r) => [r]) : 'No related searches';
  });
}

/**
 * Fetches a web page and returns its main text as Markdown, in one cell.
 *
 * @param {string} url The page address.
 * @param {string} country Optional. Two-letter country code to fetch the page from, such as "DE".
 * @return The page as Markdown.
 * @customfunction
 */
function OXY_PAGE(url, country) {
  return oxyFormula_(() => {
    const address = oxyUrl_(url);
    if (!address) return '';
    let page;
    try {
      page = oxyPage_(address, oxyCountry_(country));
    } catch (e) {
      if (e instanceof OxyTimeout) {
        throw new OxyError(
          `${e.message} Select the URL and use ${OXY_MENU} > Fetch pages, which can wait longer.`,
        );
      }
      throw e;
    }
    if (page.siteStatus >= 400) throw new OxyError(`The site answered HTTP ${page.siteStatus}.`);
    if (!page.markdown.trim()) {
      throw new OxyError(
        `The page came back empty. If it needs JavaScript, use ${OXY_MENU} > Fetch pages with JavaScript on.`,
      );
    }
    return oxyFitCell_(page.markdown);
  });
}

// ---- Helpers ------------------------------------------------------------------------------

/** Runs a formula body; errors show in the cell as #ERROR! with the message on hover. */
function oxyFormula_(body) {
  try {
    return body();
  } catch (e) {
    if (e instanceof OxyError) throw new Error(e.message);
    throw e;
  }
}

function oxyText_(value, name) {
  if (Array.isArray(value)) {
    throw new OxyError(`Give one ${name} per formula, not a range.`);
  }
  return value === undefined || value === null ? '' : String(value).trim();
}

function oxyCountry_(value) {
  const country = oxyText_(value, 'country').toUpperCase();
  if (country && !/^[A-Z]{2}$/.test(country)) {
    throw new OxyError(`"${country}" is not a two-letter country code (such as DE or US).`);
  }
  return country;
}

function oxyMaxResults_(value) {
  if (value === undefined || value === null || value === '') return 10;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 20) {
    throw new OxyError('max_results must be a whole number from 1 to 20.');
  }
  return n;
}

function oxyUrl_(value) {
  let url = oxyText_(value, 'URL');
  if (!url) return '';
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) url = `https://${url}`;
  if (!/^https?:\/\/[^\s/]+\.[^\s/]+/i.test(url)) {
    throw new OxyError(`"${oxyText_(value, 'URL')}" does not look like a web address.`);
  }
  return url;
}

function oxyFitCell_(text) {
  if (text.length <= OXY_CELL_LIMIT) return text;
  const note = '\n\n[Cut at 50,000 characters, the most a cell holds.]';
  return text.slice(0, OXY_CELL_LIMIT - note.length) + note;
}
