export type FreeModelRef = { id: string };

type ModelCooldown = {
  until: number;
  failures: number;
  recordedAt: number;
};

const MIN_RETRY_AFTER_MS = 1_000;
const MAX_RETRY_AFTER_MS = 24 * 60 * 60_000;
const DEFAULT_RATE_LIMIT_MS = 60_000;
const MAX_BACKOFF_MS = 15 * 60_000;
const EXPIRED_RECORD_TTL_MS = 24 * 60 * 60_000;

function boundedDelay(delayMs: number) {
  return Math.max(MIN_RETRY_AFTER_MS, Math.min(MAX_RETRY_AFTER_MS, Math.ceil(delayMs)));
}

export function parseRetryAfterMs(value: string | null, now = Date.now()): number | undefined {
  if (!value?.trim()) return undefined;

  const seconds = Number(value);
  if (Number.isFinite(seconds)) return boundedDelay(seconds * 1_000);

  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return undefined;
  return boundedDelay(timestamp - now);
}

export function statusOf(error: unknown): number | undefined {
  if (!error || typeof error !== "object" || !("status" in error)) return undefined;
  const status = Number((error as { status?: unknown }).status);
  return Number.isFinite(status) ? status : undefined;
}

export function retryAfterMsOf(error: unknown): number | undefined {
  if (!error || typeof error !== "object" || !("retryAfterMs" in error)) return undefined;
  const retryAfterMs = Number((error as { retryAfterMs?: unknown }).retryAfterMs);
  return Number.isFinite(retryAfterMs) && retryAfterMs > 0
    ? boundedDelay(retryAfterMs)
    : undefined;
}

export class FreeModelsCoolingDownError extends Error {
  readonly status = 429;

  constructor(readonly retryAfterMs: number) {
    super("All eligible free assistant models are cooling down");
    this.name = "FreeModelsCoolingDownError";
  }
}

export class FreeModelCooldowns {
  private readonly records = new Map<string, ModelCooldown>();

  recordRateLimit(modelId: string, upstreamRetryAfterMs?: number, now = Date.now()) {
    const previous = this.records.get(modelId);
    const failures = (previous?.failures ?? 0) + 1;
    const fallbackDelay = Math.min(
      DEFAULT_RATE_LIMIT_MS * 2 ** Math.min(failures - 1, 10),
      MAX_BACKOFF_MS,
    );
    const delay = upstreamRetryAfterMs === undefined
      ? fallbackDelay
      : boundedDelay(upstreamRetryAfterMs);

    this.records.set(modelId, { until: now + delay, failures, recordedAt: now });
    return delay;
  }

  available<T extends FreeModelRef>(models: T[], now = Date.now()) {
    for (const [modelId, record] of this.records) {
      if (now - record.recordedAt > EXPIRED_RECORD_TTL_MS) this.records.delete(modelId);
    }
    return models.filter((model) => (this.records.get(model.id)?.until ?? 0) <= now);
  }

  nextRetryAfterMs(modelIds: string[], now = Date.now()): number | undefined {
    const waits = modelIds
      .map((modelId) => (this.records.get(modelId)?.until ?? 0) - now)
      .filter((wait) => wait > 0);
    return waits.length ? Math.min(...waits) : undefined;
  }

  clear(modelId: string) {
    this.records.delete(modelId);
  }
}

export async function runWithFreeModelFallback<TModel extends FreeModelRef, TResult>(
  models: TModel[],
  cooldowns: FreeModelCooldowns,
  attempt: (model: TModel) => Promise<TResult>,
  canTryAnother: (error: unknown) => boolean,
  now: () => number = Date.now,
): Promise<TResult> {
  const candidates = cooldowns.available(models, now());
  if (candidates.length === 0) {
    const retryAfterMs = cooldowns.nextRetryAfterMs(models.map((model) => model.id), now());
    if (retryAfterMs !== undefined) throw new FreeModelsCoolingDownError(retryAfterMs);
    throw new Error("No eligible free assistant model is available");
  }

  let lastError: unknown;
  let sawRateLimit = false;
  for (const model of candidates) {
    try {
      const result = await attempt(model);
      cooldowns.clear(model.id);
      return result;
    } catch (error) {
      lastError = error;
      if (statusOf(error) === 429) {
        cooldowns.recordRateLimit(model.id, retryAfterMsOf(error), now());
        sawRateLimit = true;
      }
      if (!canTryAnother(error)) throw error;
    }
  }

  if (sawRateLimit) {
    const retryAfterMs = cooldowns.nextRetryAfterMs(models.map((model) => model.id), now());
    if (retryAfterMs !== undefined) throw new FreeModelsCoolingDownError(retryAfterMs);
  }
  throw lastError instanceof Error ? lastError : new Error("All eligible free models failed");
}
