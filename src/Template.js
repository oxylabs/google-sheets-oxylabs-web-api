// Builds the example tabs of the public template. Maintainers run it once from the Apps
// Script editor (select setUpTemplateTabs, then Run); users never need it.

function setUpTemplateTabs() {
  const book = SpreadsheetApp.getActive();
  const tab = (name) => book.getSheetByName(name) || book.insertSheet(name);
  const bold = (range) => range.setFontWeight('bold');

  const start = tab('Start here');
  start.clear();
  start.getRange('A1:A12').setValues([
    ['Oxylabs Web API for Google Sheets'],
    [''],
    ['1. Oxylabs menu > Set API key. Google asks for permission the first time (see the README).'],
    ['2. Search tab: =OXY_SEARCH(query, country) lists web results as seen from a country.'],
    ['3. Related tab: =OXY_RELATED(query, country) lists related searches, for keyword ideas.'],
    ['4. Pages tab: =OXY_PAGE(url) puts a page\'s text into a cell, as Markdown.'],
    ['5. Google ranks tab: select the rows, then Oxylabs > Check Google ranks for selected rows.'],
    [''],
    ['Every formula result is cached for 6 hours. Oxylabs > Refresh selected formulas runs them again.'],
    ['Oxylabs > Freeze selected results as values keeps results and stops further requests.'],
    ['Anyone who can edit this file can run the formulas with the owner\'s key: share as a viewer.'],
    [`Docs: ${OXY_DOCS_URL}`],
  ]);
  bold(start.getRange('A1')).setFontSize(14);
  start.setColumnWidth(1, 900);

  const search = tab('Search');
  search.clear();
  search.getRange('A1:B2').setValues([
    ['Query', 'Country'],
    ['best running shoes', 'DE'],
  ]);
  search.getRange('A4').setFormula('=OXY_SEARCH(A2, B2)');
  bold(search.getRange('A1:B1'));

  const related = tab('Related');
  related.clear();
  related.getRange('A1:B2').setValues([
    ['Query', 'Country'],
    ['project management software', 'US'],
  ]);
  related.getRange('A4').setFormula('=OXY_RELATED(A2, B2)');
  bold(related.getRange('A1:B1'));

  const pages = tab('Pages');
  pages.clear();
  pages.getRange('A1:B1').setValues([['URL', 'Page text']]);
  pages.getRange('A2').setValue('https://example.com');
  pages.getRange('B2').setFormula('=OXY_PAGE(A2)');
  bold(pages.getRange('A1:B1'));
  pages.setColumnWidth(2, 600);

  const ranks = tab('Google ranks');
  ranks.clear();
  ranks.getRange('A1:F3').setValues([
    ['Keyword', 'Domain', 'Country', 'Position', 'Ranking URL', 'Checked at'],
    ['car insurance', 'geico.com', 'US', '', '', ''],
    ['pizza delivery', 'dominos.co.uk', 'GB', '', '', ''],
  ]);
  bold(ranks.getRange('A1:F1'));
  ranks.getRange('F2:F').setNumberFormat('yyyy-mm-dd hh:mm');

  book.setActiveSheet(start);
  // A new spreadsheet's empty default tab.
  const blank = book.getSheetByName('Sheet1');
  if (blank && blank.getLastRow() === 0 && blank.getLastColumn() === 0) book.deleteSheet(blank);
}
