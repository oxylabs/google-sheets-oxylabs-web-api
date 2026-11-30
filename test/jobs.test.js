const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./harness');

const later = () => Date.now() + 60 * 60 * 1000;

function googleBody(urls) {
  return {
    state: 'done',
    results: [
      {
        json: { results: { organic: urls.map((url, i) => ({ pos: i + 1, url, title: `R${i + 1}` })) } },
      },
    ],
  };
}

test('rank jobs are queued, polled and collected', () => {
  let polls = 0;
  const { get, requests, docProps } = load({
    handler: (r) => {
      if (r.method === 'post') return { status: 202, body: { state: 'pending', metadata: { request_id: 'r1' } } };
      return ++polls < 3
        ? { body: { state: 'pending' } }
        : { body: googleBody(['https://other.example/', 'https://www.shop.example/x']) };
    },
  });
  const [result] = get('oxyRunJobs_')([get('oxyRankJob_')('shoes', 'DE')], later());

  assert.equal(requests[0].url, 'https://webapi.oxylabs.io/v1/async/scrape/google/search');
  assert.deepEqual(requests[0].body, { query: 'shoes', output: ['json'], location: 'DE' });
  assert.equal(requests[1].url, 'https://webapi.oxylabs.io/v1/async/scrape/r1');
  assert.equal(requests[1].method, 'get');
  assert.equal(result.state, 'done');
  assert.deepEqual(JSON.parse(JSON.stringify(get('oxyRankOf_')(result.data, 'shop.example'))), {
    position: 2,
    url: 'https://www.shop.example/x',
  });
  assert.equal(get('oxyRankOf_')(result.data, 'missing.example'), null);
  assert.deepEqual(docProps.data, {}, 'collected requests are forgotten');
});

test('unfinished jobs stay pending and the next run collects them without paying again', () => {
  let ready = false;
  const handler = (r) => {
    if (r.method === 'post') return { status: 202, body: { state: 'pending', metadata: { request_id: 'r9' } } };
    return ready ? { body: googleBody(['https://shop.example/']) } : { body: { state: 'pending' } };
  };
  const first = load({ handler });
  const job = first.get('oxyRankJob_')('shoes', '');
  const [pending] = first.get('oxyRunJobs_')([job], Date.now() + 20000);
  assert.equal(pending.state, 'pending');
  assert.equal(Object.keys(first.docProps.data).length, 1);

  // Same document, next run.
  ready = true;
  const posts = first.requests.filter((r) => r.method === 'post').length;
  const [done] = first.get('oxyRunJobs_')([job], later());
  assert.equal(done.state, 'done');
  assert.equal(first.requests.filter((r) => r.method === 'post').length, posts, 'no second POST');
});

test('page jobs run synchronously first and only queue on a timeout', () => {
  const { get, requests } = load({
    handler: (r) => {
      if (r.url.endsWith('/v1/scrape')) {
        return r.body.url.includes('slow')
          ? { status: 504, body: { title: 'REQUEST_FAILED_SCRAPE_TIMEOUT' } }
          : { body: { state: 'done', results: [{ markdown: 'fast' }] } };
      }
      if (r.method === 'post') return { status: 202, body: { metadata: { request_id: 's1' } } };
      return { body: { state: 'done', results: [{ markdown: 'slow' }] } };
    },
  });
  const jobs = ['https://fast.example', 'https://slow.example'].map((url) => ({
    path: '/v1/scrape',
    body: { url, output: ['markdown'] },
    queue: false,
  }));
  const results = get('oxyRunJobs_')(jobs, later());
  assert.deepEqual(
    results.map((r) => r.data.results[0].markdown),
    ['fast', 'slow'],
  );
  assert.deepEqual(
    requests.map((r) => r.url.replace('https://webapi.oxylabs.io', '')),
    ['/v1/scrape', '/v1/scrape', '/v1/async/scrape', '/v1/async/scrape/s1'],
  );
});

test('a failed row does not stop the others; 401 stops the run', () => {
  const { get } = load({
    handler: (r) =>
      r.body.url.includes('bad')
        ? { status: 500, body: { state: 'faulted', title: 'REQUEST_FAILED' } }
        : { body: { state: 'done', results: [{ markdown: 'ok' }] } },
  });
  const job = (url) => ({ path: '/v1/scrape', body: { url, output: ['markdown'] }, queue: false });
  const [bad, good] = get('oxyRunJobs_')([job('https://bad.example'), job('https://good.example')], later());
  assert.equal(bad.state, 'failed');
  assert.match(bad.error, /REQUEST_FAILED/);
  assert.equal(good.state, 'done');

  const denied = load({ handler: () => ({ status: 401, body: {} }) });
  assert.throws(
    () => denied.get('oxyRunJobs_')([job('https://a.example')], later()),
    (e) => /rejected the API key/.test(e.message),
  );
});

test('domains are normalised', () => {
  const { get } = load({ handler: () => ({}) });
  const domain = get('oxyDomain_');
  assert.equal(domain('https://www.Example.co.uk/path?q=1'), 'example.co.uk');
  assert.equal(domain('shop.example.com'), 'shop.example.com');
  assert.equal(domain('example.com:8080'), 'example.com');
  assert.equal(domain('not a domain'), '');
  assert.equal(domain(''), '');
});
