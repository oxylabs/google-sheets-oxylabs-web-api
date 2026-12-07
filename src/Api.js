// Calls to the Oxylabs Web API, the stored key and the result cache.

/** An error whose message is meant for the person at the sheet. */
class OxyError extends Error {}

/** The API gave up on a synchronous scrape; the same request can be queued instead. */
class OxyTimeout extends OxyError {}

// A function, not a constant: Apps Script runs the files in alphabetical order, so OXY_MENU
// (Config.js) does not exist yet while this file loads.
function oxyNoKey_() {
  return `No Oxylabs API key yet. Open ${OXY_MENU} > Set API key (it also asks Google for permission once).`;
}

function oxyApiKey_() {
  return (PropertiesService.getUserProperties().getProperty(OXY_KEY_PROPERTY) || '').trim();
}

/** UrlFetchApp request parameters; `url` is only used by fetchAll. */
function oxyParams_(method, path, body, timeoutSeconds) {
  const key = oxyApiKey_();
  if (!key) throw new OxyError(oxyNoKey_());
  const params = {
    url: OXY_BASE_URL + path,
    method,
    muteHttpExceptions: true,
    followRedirects: false,
    headers: { Authorization: `Bearer ${key}`, 'x-oxylabs-sdk': OXY_SDK_HEADER },
  };
  if (body !== undefined) {
    params.contentType = 'application/json';
    params.payload = JSON.stringify(body);
  }
  if (timeoutSeconds) params.timeoutSeconds = timeoutSeconds;
  return params;
}

/** Turns what UrlFetchApp throws (never an HTTP status, those are muted) into an OxyError. */
function oxyFetchError_(error) {
  const message = String((error && error.message) || error);
  if (/permission/i.test(message)) return new OxyError(oxyNoKey_());
  if (/time ?out|timed out/i.test(message)) {
    return new OxyTimeout('Oxylabs did not answer in time.');
  }
  return new OxyError(`Could not reach Oxylabs: ${message}`);
}

function oxyParse_(response) {
  const status = response.getResponseCode();
  const text = response.getContentText();
  let body = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch (e) {
    body = { detail: text.slice(0, 200) };
  }
  return { status, body };
}

/** The problem-JSON details the API sends with an error, in one line. */
function oxyProblem_(body) {
  const parts = [];
  if (body.title) parts.push(body.title);
  if (body.detail && body.detail !== body.title) parts.push(body.detail);
  (body.errors || []).forEach((item) => {
    const text = typeof item === 'string' ? item : item.detail || item.message || item.title;
    const where = item && item.pointer ? `${item.pointer}: ` : '';
    if (text) parts.push(where + text);
  });
  const requestId = body.metadata && body.metadata.request_id;
  if (requestId) parts.push(`request_id ${requestId}`);
  return parts.join(' - ');
}

/** The body of a successful response, or an OxyError a person can act on. */
function oxyCheck_({ status, body }) {
  if (status === 401) {
    throw new OxyError(`Oxylabs rejected the API key (401). Check it in ${OXY_MENU} > Set API key.`);
  }
  if (status === 429) {
    throw new OxyError(
      `Oxylabs said 429: out of credits or too many requests at once. ${oxyProblem_(body)}`.trim(),
    );
  }
  if (status === 504 || body.title === 'REQUEST_FAILED_SCRAPE_TIMEOUT') {
    throw new OxyTimeout('The page took too long to fetch.');
  }
  if (status >= 400 || body.state === 'faulted') {
    throw new OxyError(`Oxylabs returned ${status}: ${oxyProblem_(body) || 'no details'}`);
  }
  return body;
}

/** One request. 401, 429 and timeouts are never retried: retrying would only spend more. */
function oxyCall_(method, path, body, timeoutSeconds) {
  const params = oxyParams_(method, path, body, timeoutSeconds);
  const url = params.url;
  delete params.url;
  let response;
  try {
    response = UrlFetchApp.fetch(url, params);
  } catch (e) {
    throw oxyFetchError_(e);
  }
  return oxyCheck_(oxyParse_(response));
}

/** Several requests at once, OXY_PARALLEL at a time. Returns parsed responses in order. */
function oxyCallAll_(requests) {
  const out = [];
  for (let i = 0; i < requests.length; i += OXY_PARALLEL) {
    const batch = requests
      .slice(i, i + OXY_PARALLEL)
      .map((r) => oxyParams_(r.method, r.path, r.body, r.timeoutSeconds));
    let responses;
    try {
      responses = UrlFetchApp.fetchAll(batch);
    } catch (e) {
      throw oxyFetchError_(e);
    }
    responses.forEach((response) => out.push(oxyParse_(response)));
  }
  return out;
}

// ---- Cache --------------------------------------------------------------------------------
// Sheets reruns a custom function whenever it likes (an argument changes, the file reopens),
// and every run would spend credits. Results are kept in CacheService for 6 hours instead.
// A value may be 100 KB at most, so long text is split into parts.

const OXY_CACHE_PART_CHARS = 30000; // up to 3 bytes per UTF-16 unit stays under 100 KB

function oxyCache_() {
  return CacheService.getScriptCache();
}

/** "Clear cached results" changes the generation, which every key includes. */
function oxyCacheGeneration_() {
  return oxyCache_().get('oxy:gen') || '0';
}

function oxyCacheKey_(...parts) {
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    JSON.stringify([oxyCacheGeneration_(), ...parts]),
    Utilities.Charset.UTF_8,
  );
  return `oxy:${Utilities.base64EncodeWebSafe(digest)}`;
}

function oxyCacheGet_(key) {
  const cache = oxyCache_();
  const count = Number(cache.get(key));
  if (!count) return null;
  const keys = [];
  for (let i = 0; i < count; i++) keys.push(`${key}:${i}`);
  const parts = cache.getAll(keys);
  if (keys.some((k) => parts[k] === undefined || parts[k] === null)) return null;
  return keys.map((k) => parts[k]).join('');
}

function oxyCachePut_(key, text) {
  const values = {};
  let count = 0;
  for (let i = 0; i < text.length || count === 0; i += OXY_CACHE_PART_CHARS) {
    values[`${key}:${count}`] = text.slice(i, i + OXY_CACHE_PART_CHARS);
    count++;
  }
  values[key] = String(count);
  try {
    oxyCache_().putAll(values, OXY_CACHE_SECONDS);
  } catch (e) {
    // A full cache only costs a repeat request later.
  }
}

function oxyCacheClear_() {
  oxyCache_().put('oxy:gen', String(Date.now()), OXY_CACHE_SECONDS);
}

/** `compute()` once per 6 hours for the same parts; the result must be JSON. */
function oxyCached_(parts, compute) {
  const key = oxyCacheKey_(...parts);
  const hit = oxyCacheGet_(key);
  if (hit !== null) return JSON.parse(hit);
  const value = compute();
  oxyCachePut_(key, JSON.stringify(value));
  return value;
}

// ---- Endpoints ----------------------------------------------------------------------------

/** POST /v1/search: web results as seen from `country`, plus related searches. */
function oxySearch_(query, country, maxResults) {
  return oxyCached_(['search', query, country, maxResults], () => {
    const body = { query, max_results: maxResults };
    if (country) body.location = country;
    const data = oxyCall_('post', '/v1/search', body, OXY_FORMULA_TIMEOUT_SECONDS);
    return {
      results: (data.results || []).map((r, i) => ({
        position: (r.metadata && r.metadata.position) || i + 1,
        title: r.title || '',
        url: r.url || '',
        snippet: (r.outline || []).join(' … '),
      })),
      related: (data.related_searches || []).map((r) => r.query).filter(Boolean),
    };
  });
}

/** A scrape response's Markdown and the site's own HTTP status (a 404 page is still a 200). */
function oxyPageResult_(data) {
  const item = (data.results || [])[0] || {};
  const statuses = (item.metadata && item.metadata.statuses) || {};
  return {
    markdown: item.markdown || '',
    siteStatus: (statuses.http_request && statuses.http_request.code) || null,
  };
}

/** POST /v1/scrape inside a formula: one page as Markdown. */
function oxyPage_(url, country) {
  return oxyCached_(['page', url, country], () => {
    const body = { url, output: ['markdown'] };
    if (country) body.location = country;
    return oxyPageResult_(oxyCall_('post', '/v1/scrape', body, OXY_FORMULA_TIMEOUT_SECONDS));
  });
}
