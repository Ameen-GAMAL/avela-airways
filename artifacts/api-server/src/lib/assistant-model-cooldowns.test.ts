import assert from "node:assert/strict";
import { test } from "node:test";
import {
  FreeModelCooldowns,
  FreeModelsCoolingDownError,
  parseRetryAfterMs,
  runWithFreeModelFallback,
} from "./assistant-model-cooldowns";

function providerError(status: number, retryAfterMs?: number) {
  return Object.assign(new Error("provider unavailable"), {
    status,
    ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
  });
}

test("parses Retry-After seconds and HTTP dates", () => {
  const now = Date.parse("2026-12-06T12:00:00.000Z");

  assert.equal(parseRetryAfterMs("45", now), 45_000);
  assert.equal(parseRetryAfterMs(new Date(now + 90_000).toUTCString(), now), 90_000);
  assert.equal(parseRetryAfterMs("not-a-date", now), undefined);
});

test("uses increasing fallback cooldowns when OpenRouter omits Retry-After", () => {
  const cooldowns = new FreeModelCooldowns();
  const now = 10_000;

  assert.equal(cooldowns.recordRateLimit("model-a:free", undefined, now), 60_000);
  assert.deepEqual(cooldowns.available([{ id: "model-a:free" }], now + 59_999), []);
  assert.equal(cooldowns.available([{ id: "model-a:free" }], now + 60_000).length, 1);
  assert.equal(cooldowns.recordRateLimit("model-a:free", undefined, now + 60_000), 120_000);

  cooldowns.clear("model-a:free");
  assert.equal(cooldowns.recordRateLimit("model-a:free", undefined, now + 60_000), 60_000);
});

test("falls back to another free model after a 429 and returns its reply", async () => {
  const cooldowns = new FreeModelCooldowns();
  const models = [{ id: "first:free" }, { id: "second:free" }];
  const tried: string[] = [];
  const now = () => 100_000;

  const result = await runWithFreeModelFallback(
    models,
    cooldowns,
    async (model) => {
      tried.push(model.id);
      if (model.id === "first:free") throw providerError(429, 30_000);
      return { reply: "A useful travel answer." };
    },
    (error) => error instanceof Error,
    now,
  );

  assert.deepEqual(tried, ["first:free", "second:free"]);
  assert.deepEqual(result, { reply: "A useful travel answer." });
  assert.deepEqual(cooldowns.available(models, now()), [{ id: "second:free" }]);
});

test("reports the soonest provider cooldown when all free models return 429", async () => {
  const cooldowns = new FreeModelCooldowns();
  const models = [{ id: "first:free" }, { id: "second:free" }];
  const now = () => 200_000;

  await assert.rejects(
    runWithFreeModelFallback(
      models,
      cooldowns,
      async (model) => {
        throw providerError(429, model.id === "first:free" ? 15_000 : 45_000);
      },
      (error) => error instanceof Error,
      now,
    ),
    (error: unknown) => {
      assert.ok(error instanceof FreeModelsCoolingDownError);
      assert.equal(error.status, 429);
      assert.equal(error.retryAfterMs, 15_000);
      return true;
    },
  );

  let attempted = false;
  await assert.rejects(
    runWithFreeModelFallback(
      models,
      cooldowns,
      async () => {
        attempted = true;
        return { reply: "should not be called" };
      },
      () => true,
      now,
    ),
    (error: unknown) => {
      assert.ok(error instanceof FreeModelsCoolingDownError);
      assert.equal(error.retryAfterMs, 15_000);
      return true;
    },
  );
  assert.equal(attempted, false);
});

test("does not hide authentication failures behind model fallback", async () => {
  const cooldowns = new FreeModelCooldowns();
  const models = [{ id: "first:free" }, { id: "second:free" }];
  const tried: string[] = [];

  await assert.rejects(
    runWithFreeModelFallback(
      models,
      cooldowns,
      async (model) => {
        tried.push(model.id);
        throw providerError(401);
      },
      (error) => {
        const status = error && typeof error === "object" && "status" in error
          ? Number((error as { status?: unknown }).status)
          : undefined;
        return status === 429 || status === 404 || status === 408 || (status ?? 0) >= 500;
      },
    ),
    (error: unknown) => {
      assert.equal((error as { status?: number }).status, 401);
      return true;
    },
  );
  assert.deepEqual(tried, ["first:free"]);
});
