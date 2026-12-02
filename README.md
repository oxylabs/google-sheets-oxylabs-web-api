# Oxylabs Web API for Google Sheets

[![Oxylabs promo code](https://raw.githubusercontent.com/oxylabs/product-integrations/refs/heads/master/banners/162-google-sheets-web-api.png)](https://oxylabs.io/products/web-api?utm_source=github&utm_medium=referral&utm_content=google-sheets-oxylabs-web-api&utm_campaign=banner&groupid=877)

<p align="left">
  <a href="https://oxylabs.io/?utm_source=github&utm_medium=referral&utm_content=google-sheets-oxylabs-web-api&utm_campaign=banner&groupid=877"><img src="https://img.shields.io/badge/%F0%9F%9A%80_Get_Started-FF6B35?style=for-the-badge" alt="Get started"></a>
  <a href="https://developers.oxylabs.io/products/web-api?utm_source=github&utm_medium=referral&utm_content=google-sheets-oxylabs-web-api&utm_campaign=banner&groupid=877"><img src="https://img.shields.io/badge/%F0%9F%93%9A_Documentation-4A90E2?style=for-the-badge" alt="Documentation"></a>
  <a href="https://dashboard.oxylabs.io/?utm_source=github&utm_medium=referral&utm_content=google-sheets-oxylabs-web-api&utm_campaign=banner&groupid=877"><img src="https://img.shields.io/badge/%F0%9F%93%8A_Dashboard-2EA44F?style=for-the-badge" alt="Dashboard"></a>
  <a href="https://discord.gg/Pds3gBmKMH"><img src="https://img.shields.io/badge/%F0%9F%92%AC_Discord-5865F2?style=for-the-badge" alt="Discord"></a>
  <a href="https://www.youtube.com/@oxylabs"><img src="https://img.shields.io/badge/%E2%96%B6%EF%B8%8F_YouTube-FF0000?style=for-the-badge" alt="YouTube"></a>
</p>

Search results by country, Google rankings and page text, straight into a spreadsheet,
from the [Oxylabs Web API](https://developers.oxylabs.io/products/web-api?utm_source=github&utm_medium=referral&utm_content=google-sheets-oxylabs-web-api&groupid=877).
No code to write: formulas and an **Oxylabs** menu.

| You type | You get |
|---|---|
| `=OXY_SEARCH("best running shoes", "DE")` | Web results as seen from Germany: position, title, URL, snippet, one row each |
| `=OXY_RELATED("project management software", "US")` | Related searches, one per row, for keyword research |
| `=OXY_PAGE("https://example.com")` | The page's main text, as Markdown, in one cell |
| **Oxylabs > Check Google ranks** on rows of keyword, domain, country | Where the domain ranks on Google's first page in that country, the ranking URL and when it was checked |
| **Oxylabs > Fetch pages** on a column of URLs | Each page's text next to it, with an option to run the page's JavaScript first |

The Web API fetches pages and search results for you from the country you choose, handling
proxies, retries and blocking along the way. You need an Oxylabs account and API key; every
request is billed to that account.

## Get started

1. **[Make a copy of the template](https://docs.google.com/spreadsheets/d/1625CCtZjRMLLROr8qvfQQ-U18NEQa1SO2hqgzr3eUeo/copy)**.
   The copy, and its script, belong to you. (The Oxylabs menu only appears in your copy, not in
   the view-only template.)
2. In your copy, open **Oxylabs > Set API key**. Get a key in the
   [Oxylabs dashboard](https://dashboard.oxylabs.io/?utm_source=github&utm_medium=referral&utm_content=google-sheets-oxylabs-web-api&groupid=877).
3. Google asks you to allow the script to run (see below). Then paste the key and choose
   **Save**, or **Test** to save it and check that it works.
4. Try the formulas on the example tabs.

### Set it up yourself

1. Create a spreadsheet, then open **Extensions > Apps Script**.
2. For each `.js` file in [`src/`](src), add a script file with the same name (the `+` next to
   **Files**, then **Script**) and paste the file's contents. Add `Sidebar.html` as an
   **HTML** file.
3. In **Project Settings**, tick **Show "appsscript.json" manifest file in editor**, then replace
   that file's contents with [`src/appsscript.json`](src/appsscript.json).
4. Save, reload the spreadsheet, and continue with step 2 above. To get the example tabs, run
   `setUpTemplateTabs` from the Apps Script editor.

### The Google permission screens

The first time the script runs, Google asks you to allow it:

1. **"Authorization required"**: choose **OK** (or **Review permissions**) and pick your
   account.
2. **"Google hasn't verified this app"**: the script is your own copy, not an app reviewed by
   Google, so Google shows this warning. The "developer" it names is your own email address,
   because the copy is yours. Choose **Advanced**, then
   **Go to Oxylabs Web API for Google Sheets (unsafe)**. (People in the same Google Workspace
   organization as the copy's owner don't see this step.)
3. **"Oxylabs Web API for Google Sheets wants access to your Google Account"**: tick
   **Select all** (or each box), then **Continue**. With a box left unticked, the script can't
   work.

| Permission | Why |
|---|---|
| View and manage spreadsheets that this application has been installed in | Write results into this spreadsheet. No access to your other files. |
| Connect to an external service | Send requests to `webapi.oxylabs.io`, the only address the script is allowed to call. |
| Display and run third-party web content in prompts and sidebars inside Google applications | The API key sidebar. |

If your Google Workspace admin turned off Apps Script, or limits which external services
scripts may call, ask them to allow it.

Formulas that ran before you saved a key show `#ERROR!`; saving the key runs them again.

## Formulas

Arguments are separated with `,` or `;` depending on your spreadsheet's locale.

### `OXY_SEARCH(query, [country], [max_results], [headers])`
Web search results as seen from `country`, one row per result: position, title, URL, snippet.
- `country`: two-letter code such as `US`, `DE`, `GB`. Empty means no particular country.
- `max_results`: 1 to 20, default 10.
- `headers`: `FALSE` leaves out the header row.

Results spill into the cells below and to the right, which must be empty.

This is a fast web search for the country, not a copy of Google's results page. For Google
positions, use **Check Google ranks**.

### `OXY_RELATED(query, [country])`
Related searches for the query, one per row.

### `OXY_PAGE(url, [country])`
The page's main text as Markdown, cut at 50,000 characters (the most a cell holds). A page that
answers with an error (such as 404) shows `#ERROR!` with the reason when you hover over it.
Pages that need longer than about 25 seconds, or need JavaScript, go through
**Oxylabs > Fetch pages** instead.

## Menu actions

Formulas must finish within 30 seconds, so the slow work is in the **Oxylabs** menu, where it
can take up to a few minutes and writes plain values.

- **Check Google ranks for selected rows.** Select the rows to check (any cell in each row's
  keyword column will do). From there, the columns are keyword, domain and an optional
  two-letter country; the next 3 columns get the position on
  Google's first page (or "Not on page 1"), the ranking URL and the time of the check. Each
  keyword is one Google search, and takes about a minute; many run at once. Subdomains count as
  the domain (`shop.example.com` counts for `example.com`).
- **Fetch pages for selected URLs.** Select cells with URLs. The cell to the right of each gets
  the page text. Optionally from a country, and with the page's JavaScript run first.
- **Refresh selected formulas.** Runs the selected formulas again with fresh results.
- **Freeze selected results as values.** Replaces formulas with their results, so they never
  run again. Select the whole result (the formula cell and the rows it filled).

If an action runs out of time, the unfinished rows say so; run the action again on the same
rows to collect them. They are not requested (or billed) a second time.

## Credits, caching and sharing

- Sheets runs a formula again when its arguments change and whenever the script itself is
  updated. Reopening the spreadsheet does not run it again.
- Each formula result is cached for 6 hours, so those repeat runs, or the same formula in
  several cells, don't request it again. **Refresh selected formulas** skips the cache.
- To stop formulas from ever running again, **Freeze** them.
- The script runs with the key of the **spreadsheet's owner**. Anyone you share the
  spreadsheet with **as an editor** can make it spend that key's credits. Share as a viewer,
  or freeze the results first.

## Where your data goes

- Your API key is stored in your own Apps Script user properties: not in the spreadsheet, not
  in any cell, and never logged.
- Queries, URLs and the key are sent only to `https://webapi.oxylabs.io`. The script's manifest
  allows no other address.
- Requests carry an `x-oxylabs-sdk: oxylabs-web-api-google-sheets/<version>` header so Oxylabs
  can count how much this integration is used. It contains no personal data.

## Development

The script lives in `src/` and is deployed with [clasp](https://github.com/google/clasp).

```sh
npm install -g @google/clasp
clasp login
cp .clasp.json.example .clasp.json   # set scriptId to your own sheet-bound script
npm run check && npm test            # static checks and unit tests, no network
OXYLABS_WEB_API_KEY=... npm run live # the same code against the real API
clasp push
```

Turn on the Apps Script API at <https://script.google.com/home/usersettings> before using clasp.
The tests load the Apps Script files into Node with fake Google services (`test/harness.js`).
To build the example tabs in a fresh spreadsheet, run `setUpTemplateTabs` from the Apps Script
editor.

## License

[MIT](LICENSE)
