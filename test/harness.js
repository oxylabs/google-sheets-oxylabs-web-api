// Loads src/*.js into one VM context with fake Apps Script services, the way Apps Script
// shares one global scope across a project's files.

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const SRC = path.join(__dirname, '..', 'src');
// Apps Script runs a project's files in alphabetical order (as clasp pushes them), so a file
// must not use another file's constants while it loads. The add-on build leaves out Template.js.
const FILES = ['Api.js', 'Config.js', 'Functions.js', 'Jobs.js', 'Menu.js', 'Template.js'];

function store(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getProperty: (k) => (k in data ? data[k] : null),
    setProperty: (k, v) => {
      data[k] = String(v);
    },
    deleteProperty: (k) => {
      delete data[k];
    },
  };
}

function cache() {
  const data = new Map();
  return {
    data,
    get: (k) => (data.has(k) ? data.get(k) : null),
    put: (k, v) => data.set(k, String(v)),
    getAll: (keys) => Object.fromEntries(keys.filter((k) => data.has(k)).map((k) => [k, data.get(k)])),
    putAll: (values) => Object.entries(values).forEach(([k, v]) => data.set(k, String(v))),
  };
}

function response({ status = 200, body = {} }) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return { getResponseCode: () => status, getContentText: () => text };
}

/**
 * `handler(request)` answers each request ({url, method, headers, body, params}) with
 * {status, body}, or throws to mimic UrlFetchApp throwing. For the live test, `fetchImpl`
 * replaces the fake network and `realTime` makes Utilities.sleep really wait. `srcDir` loads
 * another copy of the code (the add-on build), and `ui` stands in for SpreadsheetApp.getUi().
 * Returns the script's globals through `get(name)`, plus the fakes.
 */
function load({ handler, key = 'test-key', fetchImpl, realTime = false, srcDir = SRC, ui } = {}) {
  const requests = [];
  const userProps = store(key ? { OXYLABS_WEB_API_KEY: key } : {});
  const docProps = store();
  const scriptCache = cache();
  let clockOffset = 0;
  const RealDate = Date;
  class FakeDate extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [RealDate.now() + clockOffset]));
    }
    static now() {
      return RealDate.now() + clockOffset;
    }
  }

  const one = (url, params) => {
    const request = {
      url,
      method: params.method,
      headers: params.headers,
      body: params.payload === undefined ? undefined : JSON.parse(params.payload),
      params,
    };
    requests.push(request);
    if (fetchImpl) return fetchImpl(url, params);
    return response(handler(request));
  };

  const context = {
    console,
    Date: FakeDate,
    UrlFetchApp: {
      fetch: one,
      fetchAll: (list) => list.map(({ url, ...params }) => one(url, params)),
    },
    PropertiesService: {
      getUserProperties: () => userProps,
      getDocumentProperties: () => docProps,
    },
    CacheService: { getScriptCache: () => scriptCache },
    SpreadsheetApp: { getUi: () => ui },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, text) => [...crypto.createHash(alg).update(text, 'utf8').digest()],
      base64EncodeWebSafe: (bytes) => Buffer.from(bytes).toString('base64url'),
      sleep: (ms) => {
        if (realTime) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
        else clockOffset += ms;
      },
    },
  };
  vm.createContext(context);
  const source = FILES.filter((f) => fs.existsSync(path.join(srcDir, f)))
    .map((f) => fs.readFileSync(path.join(srcDir, f), 'utf8'))
    .join('\n;\n');
  const get = vm.runInContext(`${source}\n;(name) => eval(name)`, context, { filename: 'src.js' });
  return { get, requests, userProps, docProps, scriptCache, response };
}

module.exports = { load, response };
