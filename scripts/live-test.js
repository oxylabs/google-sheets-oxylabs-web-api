// Runs the Apps Script code in Node against the real Oxylabs Web API.
// Needs OXYLABS_WEB_API_KEY. UrlFetchApp is synchronous, so each request runs in a child
// process (the request, key included, goes over stdin, never on the command line).

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { load } = require('../test/harness');

const CHILD = `
let input = '';
process.stdin.on('data', (d) => (input += d));
process.stdin.on('end', async () => {
  const { url, method, headers, payload, contentType, timeoutSeconds } = JSON.parse(input);
  const res = await fetch(url, {
    method: method.toUpperCase(),
    headers: { ...headers, ...(contentType ? { 'Content-Type': contentType } : {}) },
    body: payload,
    redirect: 'manual',
    signal: AbortSignal.timeout((timeoutSeconds || 120) * 1000),
  });
  process.stdout.write(JSON.stringify({ status: res.status, text: await res.text() }));
});
`;

function fetchSync(url, params) {
  const run = spawnSync(process.execPath, ['-e', CHILD], {
    input: JSON.stringify({ url, ...params }),
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (run.status !== 0) throw new Error(`fetch failed: ${run.stderr.split('\n')[0]}`);
  const { status, text } = JSON.parse(run.stdout);
  return { getResponseCode: () => status, getContentText: () => text };
}

const key = process.env.OXYLABS_WEB_API_KEY;
if (!key) {
  console.error('Set OXYLABS_WEB_API_KEY.');
  process.exit(1);
}

function step(name, fn) {
  const started = Date.now();
  const value = fn();
  console.log(`ok  ${name} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
  return value;
}

const { get, requests } = load({ key, fetchImpl: fetchSync, realTime: true });

const rows = step('OXY_SEARCH', () => get('OXY_SEARCH')('best running shoes', 'DE'));
assert.equal(rows[0][0], 'Position');
assert.ok(rows.length >= 2, 'at least one result');
assert.match(rows[1][2], /^https?:\/\//);

const before = requests.length;
const related = step('OXY_RELATED (cached search)', () => get('OXY_RELATED')('best running shoes', 'DE'));
assert.ok(Array.isArray(related) || typeof related === 'string');
assert.equal(requests.length, before, 'OXY_RELATED reuses the cached search');

const page = step('OXY_PAGE', () => get('OXY_PAGE')('https://example.com'));
assert.match(page, /Example Domain|documentation examples/);

const [rank] = step('Google rank (queued + polled)', () =>
  get('oxyRunJobs_')([get('oxyRankJob_')('car insurance', 'US')], Date.now() + 5 * 60 * 1000),
);
assert.equal(rank.state, 'done', rank.error || 'still pending after 5 minutes');
const organic = rank.data.results[0].json.results.organic;
assert.ok(organic.length > 0, 'organic results');
const top = get('oxyDomain_')(organic[0].url);
assert.equal(get('oxyRankOf_')(rank.data, top).position, organic[0].pos);

assert.ok(requests.every((r) => r.headers['x-oxylabs-sdk'].startsWith('oxylabs-web-api-google-sheets/')));
console.log(`all live checks passed (${requests.length} requests)`);
