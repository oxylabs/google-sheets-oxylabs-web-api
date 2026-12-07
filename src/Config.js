// Shared settings. Every file in src/ shares one global scope in Apps Script.

const OXY_VERSION = '0.1.0';
// The copyable template (false) or the Marketplace add-on (true): scripts/build-addon.js sets it.
const OXY_ADDON = false;
// An add-on's menu sits under Extensions, named after its Marketplace listing.
const OXY_ADDON_NAME = 'Oxylabs Web API';
const OXY_MENU = OXY_ADDON ? `Extensions > ${OXY_ADDON_NAME}` : 'Oxylabs';
const OXY_BASE_URL = 'https://webapi.oxylabs.io';
const OXY_SDK_HEADER = `oxylabs-web-api-google-sheets/${OXY_VERSION} (apps-script${OXY_ADDON ? '; add-on' : ''})`;
const OXY_KEY_PROPERTY = 'OXYLABS_WEB_API_KEY';
const OXY_DOCS_URL = 'https://github.com/oxylabs/google-sheets-oxylabs-web-api#readme';

// CacheService keeps a value for at most 6 hours.
const OXY_CACHE_SECONDS = 21600;
// A custom function gets 30 s in total, so one call inside it must give up before that.
const OXY_FORMULA_TIMEOUT_SECONDS = 25;
// A menu action gets 6 minutes; stop starting new work well before that.
const OXY_ACTION_BUDGET_MS = 4.5 * 60 * 1000;
const OXY_POLL_INTERVAL_MS = 5000;
// How many requests one UrlFetchApp.fetchAll sends at once.
const OXY_PARALLEL = 10;
// A Sheets cell holds at most 50,000 characters.
const OXY_CELL_LIMIT = 50000;
