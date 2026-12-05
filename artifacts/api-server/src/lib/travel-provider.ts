/** Small, bounded, single-process provider gateway. No upstream bodies or URLs are logged. */
export class TravelError extends Error {
  constructor(public status: number, public code: "invalid_input" | "unsupported_query" | "missing_credentials" | "rate_limit" | "provider_error", message: string, public retryAfter = 60) {
    super(message);
  }
}

type Entry = { expires: number; value?: unknown; error?: TravelError };
const cache = new Map<string, Entry>();
const pending = new Map<string, Promise<unknown>>();
const budgets = new Map<string, { times: number[]; blockedUntil: number }>();
const MAX_ENTRIES = 300;

export async function cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) {
    if (hit.error) throw hit.error;
    return hit.value as T;
  }
  const existing = pending.get(key);
  if (existing) return existing as Promise<T>;
  // Bound concurrent unique requests too, not just completed cache entries.
  if (pending.size >= 24) throw new TravelError(429, "rate_limit", "Travel data is busy. Try again in a minute.");
  const promise = (async () => {
    try {
      const value = await load();
      store(key, { expires: Date.now() + ttl, value });
      return value;
    } catch (e) {
      const error = e instanceof TravelError ? e : new TravelError(502, "provider_error", "The travel provider could not be reached. Please retry in a minute.");
      store(key, { expires: Date.now() + error.retryAfter * 1000, error });
      throw error;
    } finally {
      pending.delete(key);
    }
  })();
  pending.set(key, promise);
  return promise;
}

function store(key: string, entry: Entry) {
  cache.delete(key);
  while (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
  cache.set(key, entry);
}

// Rolling windows deliberately far below free quotas. Applies across all visitors,
// including invalid upstream responses and different search routes.
export function takeBudget(provider: "weather" | "fares" | "airlines") {
  const now = Date.now();
  const budget = budgets.get(provider) ?? { times: [], blockedUntil: 0 };
  budget.times = budget.times.filter((t) => t > now - 86_400_000);
  budgets.set(provider, budget);
  const windows = [[60_000, 20], [3_600_000, 300], [86_400_000, 1500]];
  for (const [window, limit] of windows) {
    const times = budget.times.filter((t) => t > now - window);
    if (times.length >= limit) {
      throw new TravelError(429, "rate_limit", "The free travel-data request allowance is temporarily used up. Please try later.", Math.max(1, Math.ceil((times[0] + window - now) / 1000)));
    }
  }
  if (budget.blockedUntil > now) throw new TravelError(429, "rate_limit", "The provider asked us to pause requests. Please try later.", Math.ceil((budget.blockedUntil - now) / 1000));
  budget.times.push(now);
}

export async function providerJson(url: URL, provider: "weather" | "fares" | "airlines", token?: string): Promise<unknown> {
  takeBudget(provider);
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(8000),
      redirect: "error",
      headers: token ? { "X-Access-Token": token } : {},
    });
    if (response.status === 429) {
      const seconds = Number(response.headers.get("retry-after") ?? response.headers.get("x-rate-limit-reset"));
      const delay = Number.isFinite(seconds) && seconds > 0 ? Math.min(Math.ceil(seconds), 86400) : 60;
      budgets.get(provider)!.blockedUntil = Date.now() + delay * 1000;
      throw new TravelError(429, "rate_limit", "The provider's free request limit was reached. Please retry after the pause.", delay);
    }
    if (response.status === 401 || response.status === 403) throw new TravelError(503, "missing_credentials", "Fare access was not authorized. The site owner must check the Travelpayouts token and account access.");
    if (!response.ok) throw new TravelError(502, "provider_error", "The travel provider is temporarily unavailable. Retry in a minute.");
    const reader = response.body?.getReader();
    if (!reader) throw new Error("Missing response");
    let size = 0;
    const chunks: Uint8Array[] = [];
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2_000_000) { await reader.cancel(); throw new Error("Oversized response"); }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch (e) {
    if (e instanceof TravelError) throw e;
    throw new TravelError(502, "provider_error", "The travel provider timed out or sent an invalid response. Retry in a minute.");
  }
}

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new TravelError(502, "provider_error", "The provider sent an unexpected response. Please retry.");
  return value as Record<string, unknown>;
}
export const numberOrNull = (n: unknown) => typeof n === "number" && Number.isFinite(n) ? n : null;

/** Real calendar dates only, no Date rollover acceptance. */
export function validDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
