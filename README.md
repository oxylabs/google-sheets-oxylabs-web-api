# Oxylabs Web API for Google Sheets

Search results by country, Google rankings and page text, straight into a spreadsheet,
from the [Oxylabs Web API](https://developers.oxylabs.io/products/web-api?utm_source=github&utm_medium=referral&utm_content=google-sheets-oxylabs-web-api).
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

1. Open the template and choose **File > Make a copy**. The copy, and its script, belong to you.
2. In your copy, open **Oxylabs > Set API key**. Get a key in the
   [Oxylabs dashboard](https://dashboard.oxylabs.io).
3. Google asks you to allow the script to run (see below). Then paste the key, **Save**, and
   **Test**.
4. Try the formulas on the example tabs.

### The Google permission screens

The script is a copy you own, not an app reviewed by Google, so the first time it runs Google
shows **"Google hasn't verified this app"**. Choose **Advanced**, then **Go to … (unsafe)**,
and allow the three permissions it asks for:

| Permission | Why |
|---|---|
| See, edit, create and delete only the spreadsheet it is installed in | Write results into this spreadsheet. No access to your other files. |
| Display and run third-party web content in prompts and sidebars | The API key sidebar. |
| Connect to an external service | Send requests to `webapi.oxylabs.io`, the only address the script is allowed to call. |

Users of a Google Workspace account whose admin turned off Apps Script, or limits which
external services scripts may call, need their admin to allow it.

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

- **Check Google ranks for selected rows.** Select rows of keyword, domain and (optional)
  two-letter country, without the header. The 3 columns to the right get the position on
  Google's first page (or "Not on page 1"), the ranking URL and the time of the check. Each
  keyword is one Google search, and takes about a minute; many run at once. Subdomains count as
  the domain (`shop.example.com` counts for `example.com`).
- **Fetch pages for selected URLs.** Select a column of URLs. The cell to the right of each gets
  the page text. Optionally from a country, and with the page's JavaScript run first.
- **Refresh selected formulas.** Runs the selected formulas again with fresh results.
- **Freeze selected results as values.** Replaces formulas with their results, so they never
  run again. Select the whole result (the formula cell and the rows it filled).

If an action runs out of time, the unfinished rows say so; run the action again on the same
rows to collect them. They are not requested (or billed) a second time.

## Credits, caching and sharing

- Each formula result is cached for 6 hours, so Sheets recalculating (or the same formula in
  several cells) does not request it again. **Refresh selected formulas** skips the cache.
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
