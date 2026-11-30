const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./harness');

const SEARCH_BODY = {
  state: 'done',
  results: [
    { title: 'First', url: 'https://a.example/1', outline: ['one', 'two'], metadata: { position: 1 } },
    { title: 'Second', url: 'https://b.example/2', outline: [], metadata: { position: 2 } },
  ],
  related_searches: [{ query: 'alpha' }, { query: 'beta' }],
};

/** The message of what `fn` throws (VM errors are not this realm's Error). */
function thrown(fn) {
  try {
    fn();
  } catch (e) {
    return e.message;
  }
  assert.fail('expected an error');
}

test('OXY_SEARCH sends the key, the SDK header and the country', () => {
  const { get, requests } = load({ handler: () => ({ body: SEARCH_BODY }) });
  const rows = get('OXY_SEARCH')('running shoes', 'de', 5);

  assert.equal(requests.length, 1);
  const [request] = requests;
  assert.equal(request.url, 'https://webapi.oxylabs.io/v1/search');
  assert.equal(request.method, 'post');
  assert.equal(request.headers.Authorization, 'Bearer test-key');
  assert.match(request.headers['x-oxylabs-sdk'], /^oxylabs-web-api-google-sheets\/\d+\.\d+\.\d+ \(apps-script\)$/);
  assert.deepEqual(request.body, { query: 'running shoes', max_results: 5, location: 'DE' });
  assert.equal(request.params.timeoutSeconds, 25);
  assert.deepEqual(JSON.parse(JSON.stringify(rows)), [
    ['Position', 'Title', 'URL', 'Snippet'],
    [1, 'First', 'https://a.example/1', 'one … two'],
    [2, 'Second', 'https://b.example/2', ''],
  ]);
});

test('OXY_SEARCH without headers, without a country', () => {
  const { get, requests } = load({ handler: () => ({ body: SEARCH_BODY }) });
  const rows = get('OXY_SEARCH')('shoes', '', '', false);
  assert.equal(rows.length, 2);
  assert.deepEqual(requests[0].body, { query: 'shoes', max_results: 10 });
});

test('results are cached: a repeat formula and OXY_RELATED spend nothing', () => {
  const { get, requests } = load({ handler: () => ({ body: SEARCH_BODY }) });
  get('OXY_SEARCH')('shoes', 'US');
  get('OXY_SEARCH')('shoes', 'us');
  const related = get('OXY_RELATED')('shoes', 'US');
  assert.equal(requests.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(related)), [['alpha'], ['beta']]);
});

test('clearing the cache makes the next run fetch again', () => {
  const { get, requests } = load({ handler: () => ({ body: SEARCH_BODY }) });
  get('OXY_SEARCH')('shoes');
  get('oxyCacheClear_')();
  get('OXY_SEARCH')('shoes');
  assert.equal(requests.length, 2);
});

test('empty input gives an empty cell and no request', () => {
  const { get, requests } = load({ handler: () => ({ body: SEARCH_BODY }) });
  assert.equal(get('OXY_SEARCH')(''), '');
  assert.equal(get('OXY_PAGE')(undefined), '');
  assert.equal(requests.length, 0);
});

test('bad arguments are explained, not sent', () => {
  const { get, requests } = load({ handler: () => ({ body: SEARCH_BODY }) });
  assert.match(thrown(() => get('OXY_SEARCH')('x', 'Germany')), /two-letter country code/);
  assert.match(thrown(() => get('OXY_SEARCH')('x', 'DE', 50)), /1 to 20/);
  assert.match(thrown(() => get('OXY_SEARCH')([['a'], ['b']])), /not a range/);
  assert.match(thrown(() => get('OXY_PAGE')('not a url')), /does not look like a web address/);
  assert.equal(requests.length, 0);
});

test('no key: tells the user where to set it', () => {
  const { get, requests } = load({ key: null, handler: () => ({ body: SEARCH_BODY }) });
  assert.match(thrown(() => get('OXY_SEARCH')('shoes')), /Set API key/);
  assert.equal(requests.length, 0);
});

test('missing permission (formula before the menu was used) points to the menu', () => {
  const { get } = load({
    handler: () => {
      throw new Error('You do not have permission to call UrlFetchApp.fetch.');
    },
  });
  assert.match(thrown(() => get('OXY_SEARCH')('shoes')), /Set API key/);
});

test('401 and 429 are reported once, never retried, and never echo the key', () => {
  for (const [status, pattern] of [
    [401, /rejected the API key/],
    [429, /429/],
  ]) {
    const { get, requests } = load({
      key: 'secret-key-123',
      handler: () => ({ status, body: { title: 'NOPE', detail: 'Bearer secret-key-123' } }),
    });
    const message = thrown(() => get('OXY_SEARCH')('shoes'));
    assert.match(message, pattern);
    assert.equal(requests.length, 1);
    if (status === 401) assert.doesNotMatch(message, /secret-key-123/);
  }
});

test('other API errors carry the problem details', () => {
  const { get } = load({
    handler: () => ({
      status: 422,
      body: {
        title: 'VALIDATION_ERROR',
        detail: 'Invalid input',
        errors: [{ pointer: '/location', detail: 'unknown' }],
        metadata: { request_id: '42' },
      },
    }),
  });
  assert.equal(
    thrown(() => get('OXY_SEARCH')('shoes')),
    'Oxylabs returned 422: VALIDATION_ERROR - Invalid input - /location: unknown - request_id 42',
  );
});

test('errors are not cached', () => {
  let calls = 0;
  const { get } = load({
    handler: () => (++calls === 1 ? { status: 500, body: { state: 'faulted' } } : { body: SEARCH_BODY }),
  });
  thrown(() => get('OXY_SEARCH')('shoes'));
  assert.equal(get('OXY_SEARCH')('shoes').length, 3);
});

function pageBody(markdown, code = 200) {
  return {
    state: 'done',
    results: [{ markdown, metadata: { statuses: { http_request: { code } } } }],
  };
}

test('OXY_PAGE returns Markdown and adds https:// to bare domains', () => {
  const { get, requests } = load({ handler: () => ({ body: pageBody('# Hello') }) });
  assert.equal(get('OXY_PAGE')('example.com', 'gb'), '# Hello');
  assert.deepEqual(requests[0].body, { url: 'https://example.com', output: ['markdown'], location: 'GB' });
  assert.equal(requests[0].url, 'https://webapi.oxylabs.io/v1/scrape');
});

test('OXY_PAGE flags the site\'s own error status and empty pages', () => {
  let body = pageBody('Not found', 404);
  const { get } = load({ handler: () => ({ body }) });
  assert.match(thrown(() => get('OXY_PAGE')('https://example.com/a')), /HTTP 404/);
  body = pageBody('  ');
  assert.match(thrown(() => get('OXY_PAGE')('https://example.com/b')), /came back empty/);
});

test('OXY_PAGE: a timeout points to the menu action and is not retried', () => {
  const { get, requests } = load({
    handler: () => ({ status: 504, body: { title: 'REQUEST_FAILED_SCRAPE_TIMEOUT' } }),
  });
  assert.match(thrown(() => get('OXY_PAGE')('https://slow.example')), /Fetch pages/);
  assert.equal(requests.length, 1);
});

test('OXY_PAGE: long pages are cut to fit a cell, and cached in parts', () => {
  const long = 'x'.repeat(70000);
  const { get, requests, scriptCache } = load({ handler: () => ({ body: pageBody(long) }) });
  const first = get('OXY_PAGE')('https://big.example');
  assert.equal(first.length, 50000);
  assert.match(first, /Cut at 50,000 characters/);
  for (const value of scriptCache.data.values()) assert.ok(value.length <= 30000);
  assert.equal(get('OXY_PAGE')('https://big.example'), first);
  assert.equal(requests.length, 1);
});
