import { logger } from "./logger";

const COINGECKO_BASE = "https://api.coingecko.com/api/v3";

// Error that preserves the upstream HTTP status so callers can distinguish a
// genuine "not found" (404) from a transient rate-limit / upstream failure
// (429 / 5xx / network), which must never be surfaced to the user as a 404.
export class CoinGeckoError extends Error {
  status: number;
  notFound: boolean;
  constructor(status: number, message: string) {
    super(message);
    this.name = "CoinGeckoError";
    this.status = status;
    this.notFound = status === 404;
  }
}

interface CacheEntry {
  data: unknown;
  freshUntil: number;
  storedAt: number;
}

type MinimalLogger = Pick<typeof logger, "info" | "warn" | "error">;

interface CgFetchOptions {
  // Freshness window: within this, a cached value is returned without a network
  // call. Default 60s.
  ttlMs?: number;
  // Retries on transient (429 / 5xx / network) failures. Default 2.
  retries?: number;
  log?: MinimalLogger;
}

// How long a stale cached value may be served when the upstream is failing.
const STALE_TTL_MS = 30 * 60 * 1000;

const cache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<unknown>>();

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function rawFetch(path: string): Promise<unknown> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (process.env.COINGECKO_API_KEY) {
    headers["x-cg-demo-api-key"] = process.env.COINGECKO_API_KEY;
  }
  const res = await fetch(`${COINGECKO_BASE}${path}`, { headers });
  if (!res.ok) {
    throw new CoinGeckoError(res.status, `CoinGecko ${res.status} ${res.statusText}`);
  }
  return res.json();
}

// Cached, de-duplicated, rate-limit-resilient CoinGecko fetch.
// - Serves a fresh cached value when available (no network call).
// - De-duplicates concurrent identical requests into one upstream call.
// - Retries transient failures (429 / 5xx / network) with exponential backoff.
// - On exhausted retries, serves a stale cached value (within STALE_TTL_MS)
//   rather than throwing.
// - A genuine 404 is thrown immediately (never retried, never served stale).
export async function cgFetch(path: string, options: CgFetchOptions = {}): Promise<any> {
  const { ttlMs = 60_000, retries = 2, log = logger } = options;
  const now = Date.now();

  const cached = cache.get(path);
  if (cached && now < cached.freshUntil) {
    log.info({ cgPath: path }, "CoinGecko cache hit");
    return cached.data;
  }

  const pending = inflight.get(path);
  if (pending) return pending;

  const task = (async () => {
    let lastErr: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const data = await rawFetch(path);
        cache.set(path, {
          data,
          freshUntil: Date.now() + ttlMs,
          storedAt: Date.now(),
        });
        return data;
      } catch (err) {
        lastErr = err;
        const status = err instanceof CoinGeckoError ? err.status : 0;
        // Genuine not-found: do not retry and do not serve stale.
        if (status === 404) throw err;
        if (attempt < retries) {
          const backoff = Math.round(400 * 2 ** attempt + Math.random() * 200);
          log.warn(
            { cgPath: path, status, attempt: attempt + 1, backoffMs: backoff },
            "CoinGecko request failed, retrying with backoff",
          );
          await sleep(backoff);
          continue;
        }
      }
    }
    // Retries exhausted — serve a stale cached value if we have a recent one.
    const stale = cache.get(path);
    if (stale && Date.now() - stale.storedAt < STALE_TTL_MS) {
      log.warn({ cgPath: path }, "CoinGecko unavailable — serving stale cache");
      return stale.data;
    }
    throw lastErr;
  })();

  inflight.set(path, task);
  try {
    return await task;
  } finally {
    inflight.delete(path);
  }
}
