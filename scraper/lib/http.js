// Polite HTTP with a per-host minimum gap between requests and retries.
// No dependencies: Node's built-in fetch and timers.

const USER_AGENT = "eq-studio-data-collector/1.0 (headphone FR database; contact via github)";

const lastRequestAt = new Map();
const hostQueue = new Map();
// Extra per-host delay that grows when a host rate-limits us and decays as
// requests succeed, so the whole run backs off under pressure instead of
// hammering a host that's screening us.
const hostPenalty = new Map();
const MAX_PENALTY_MS = 60000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function penalize(host) {
  const next = Math.min((hostPenalty.get(host) || 0) * 2 + 2000, MAX_PENALTY_MS);
  hostPenalty.set(host, next);
  return next;
}

function relax(host) {
  const current = hostPenalty.get(host) || 0;
  if (current > 0) hostPenalty.set(host, Math.max(0, current - 500));
}

// Serialize requests per host and keep at least `minGapMs` (plus any penalty)
// between them.
async function throttle(host, minGapMs) {
  const prev = hostQueue.get(host) || Promise.resolve();
  let release;
  const mine = new Promise((r) => (release = r));
  hostQueue.set(host, prev.then(() => mine));
  await prev;

  const gap = minGapMs + (hostPenalty.get(host) || 0);
  const wait = (lastRequestAt.get(host) || 0) + gap - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestAt.set(host, Date.now());
  return release;
}

// Retry-After can be seconds or an HTTP date.
function retryAfterMs(response) {
  const header = response.headers.get("retry-after");
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return seconds * 1000;
  const date = Date.parse(header);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : null;
}

export async function request(url, { minGapMs = 500, retries = 4, ...init } = {}) {
  const host = new URL(url).host;
  const release = await throttle(host, minGapMs);
  try {
    let lastError;
    for (let attempt = 0; attempt <= retries; attempt++) {
      if (attempt > 0) await sleep(1000 * 2 ** (attempt - 1));
      try {
        const response = await fetch(url, {
          ...init,
          headers: { "user-agent": USER_AGENT, ...(init.headers || {}) },
        });
        // Rate limited or screened: back the whole host off and wait out
        // Retry-After if given, then retry.
        if (response.status === 429 || response.status === 503) {
          const penalty = penalize(host);
          await sleep(retryAfterMs(response) ?? penalty);
          lastError = new Error(`${response.status} for ${url}`);
          continue;
        }
        if (response.status >= 500) {
          lastError = new Error(`${response.status} for ${url}`);
          continue;
        }
        relax(host);
        return response;
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError;
  } finally {
    release();
  }
}

export async function getText(url, options) {
  const response = await request(url, options);
  if (!response.ok) return null;
  return response.text();
}

export async function getJson(url, options) {
  const response = await request(url, options);
  if (!response.ok) return null;
  return response.json();
}
