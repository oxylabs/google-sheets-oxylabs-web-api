// Batch work for menu actions, which get 6 minutes instead of a formula's 30 s.
// A job runs synchronously first; one that times out (or must go slow, like a Google
// results page) is queued on /v1/async/... and polled. Queued request ids are kept in the
// document, so running the action again collects them instead of paying for them twice.

const OXY_PENDING_PREFIX = 'oxy:q:';
const OXY_PENDING_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * Runs `jobs` ({path, body, queue}) until each is done or `deadline` (ms since epoch) passes.
 * Returns, in order, {state: 'done', data} | {state: 'failed', error} | {state: 'pending'}.
 * A 401 or 429 stops the whole run: every other job would fail the same way.
 */
function oxyRunJobs_(jobs, deadline) {
  const store = PropertiesService.getDocumentProperties();
  const out = jobs.map(() => ({ state: 'pending' }));
  const queued = {}; // job index -> request id

  jobs.forEach((job, i) => {
    const id = oxyPendingGet_(store, job);
    if (id) queued[i] = id;
  });

  const syncIdx = jobs.map((job, i) => i).filter((i) => !queued[i] && !jobs[i].queue);
  const toQueue = jobs.map((job, i) => i).filter((i) => !queued[i] && jobs[i].queue);
  const syncResponses = oxyCallAll_(
    syncIdx.map((i) => ({ method: 'post', path: jobs[i].path, body: jobs[i].body })),
  );
  syncResponses.forEach((parsed, n) => {
    const i = syncIdx[n];
    const result = oxySettle_(parsed);
    if (result === 'timeout') toQueue.push(i);
    else out[i] = result;
  });

  const queueResponses = oxyCallAll_(
    toQueue.map((i) => ({ method: 'post', path: oxyAsyncPath_(jobs[i].path), body: jobs[i].body })),
  );
  queueResponses.forEach((parsed, n) => {
    const i = toQueue[n];
    const id = parsed.body && parsed.body.metadata && parsed.body.metadata.request_id;
    if (parsed.status < 300 && id) {
      queued[i] = id;
      oxyPendingPut_(store, jobs[i], id);
    } else {
      const result = oxySettle_(parsed);
      out[i] = result === 'timeout' ? { state: 'failed', error: 'Oxylabs could not queue it.' } : result;
    }
  });

  for (;;) {
    const waiting = Object.keys(queued).map(Number);
    if (!waiting.length) break;
    const polls = oxyCallAll_(
      waiting.map((i) => ({ method: 'get', path: `/v1/async/scrape/${encodeURIComponent(queued[i])}` })),
    );
    polls.forEach((parsed, n) => {
      const i = waiting[n];
      if (parsed.status === 404) {
        out[i] = { state: 'failed', error: 'The queued request expired. Run the action again.' };
      } else if (parsed.body.state === 'pending') {
        return;
      } else {
        const result = oxySettle_(parsed);
        out[i] = result === 'timeout' ? { state: 'failed', error: 'Oxylabs gave up on it.' } : result;
      }
      oxyPendingDelete_(store, jobs[i]);
      delete queued[i];
    });
    if (!Object.keys(queued).length || Date.now() + OXY_POLL_INTERVAL_MS > deadline) break;
    Utilities.sleep(OXY_POLL_INTERVAL_MS);
  }
  return out;
}

/** A finished response as a job result, or 'timeout'. 401 and 429 throw. */
function oxySettle_(parsed) {
  if (parsed.status === 401 || parsed.status === 429) oxyCheck_(parsed);
  try {
    return { state: 'done', data: oxyCheck_(parsed) };
  } catch (e) {
    if (e instanceof OxyTimeout) return 'timeout';
    if (e instanceof OxyError) return { state: 'failed', error: e.message };
    throw e;
  }
}

/** /v1/scrape/google/search -> /v1/async/scrape/google/search */
function oxyAsyncPath_(path) {
  return path.replace(/^\/v1\//, '/v1/async/');
}

function oxyPendingKey_(job) {
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    JSON.stringify([job.path, job.body]),
    Utilities.Charset.UTF_8,
  );
  return OXY_PENDING_PREFIX + Utilities.base64EncodeWebSafe(digest);
}

function oxyPendingGet_(store, job) {
  const raw = store.getProperty(oxyPendingKey_(job));
  if (!raw) return null;
  try {
    const { id, at } = JSON.parse(raw);
    if (Date.now() - at < OXY_PENDING_MAX_AGE_MS) return id;
  } catch (e) {
    // fall through and forget it
  }
  store.deleteProperty(oxyPendingKey_(job));
  return null;
}

function oxyPendingPut_(store, job, id) {
  store.setProperty(oxyPendingKey_(job), JSON.stringify({ id, at: Date.now() }));
}

function oxyPendingDelete_(store, job) {
  store.deleteProperty(oxyPendingKey_(job));
}

// ---- Google ranks -------------------------------------------------------------------------

/** "https://www.Example.com/page" -> "example.com"; "" when it is not a domain. */
function oxyDomain_(value) {
  const host = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .split(/[/?#:]/)[0]
    .replace(/^www\./, '');
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) ? host : '';
}

function oxyRankJob_(keyword, country) {
  const body = { query: keyword, output: ['json'] };
  if (country) body.location = country;
  return { path: '/v1/scrape/google/search', body, queue: true };
}

/** The first organic result on `domain` or a subdomain of it: {position, url} or null. */
function oxyRankOf_(data, domain) {
  const page = ((data.results || [])[0] || {}).json || {};
  const organic = (page.results && page.results.organic) || [];
  if (!page.results) throw new OxyError('Google returned a page Oxylabs could not read.');
  for (const result of organic) {
    const host = oxyDomain_(result.url);
    if (host && (host === domain || host.endsWith(`.${domain}`))) {
      return { position: result.pos, url: result.url };
    }
  }
  return null;
}
