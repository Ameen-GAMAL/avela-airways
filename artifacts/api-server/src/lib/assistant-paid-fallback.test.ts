import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import http from "node:http";
import type { AddressInfo } from "node:net";
import app from "../app";

const originalFetch = globalThis.fetch;
const originalApiKey = process.env.OPENROUTER_API_KEY;
let server: http.Server;
let port = 0;

before(async () => {
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  port = (server.address() as AddressInfo).port;
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
  if (originalApiKey === undefined) delete process.env.OPENROUTER_API_KEY;
  else process.env.OPENROUTER_API_KEY = originalApiKey;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalApiKey === undefined) delete process.env.OPENROUTER_API_KEY;
  else process.env.OPENROUTER_API_KEY = originalApiKey;
});

function requestAssistant(content: string) {
  return new Promise<{
    status: number;
    body: Record<string, unknown>;
  }>((resolve, reject) => {
    const body = JSON.stringify({ messages: [{ role: "user", content }] });
    const request = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path: "/api/assistant/chat",
        method: "POST",
        headers: { "content-type": "application/json", "content-length": Buffer.byteLength(body) },
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => {
          try {
            resolve({
              status: response.statusCode ?? 0,
              body: JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>,
            });
          } catch (error) {
            reject(error);
          }
        });
      },
    );
    request.on("error", reject);
    request.end(body);
  });
}

test("uses paid fallback only after free failure and skips it for FAQ cache hits or an exhausted cap", async () => {
  process.env.OPENROUTER_API_KEY = "test-openrouter-key";
  const freeModelId = "test/free-model:free";
  const paidModelId = "upstage/solar-mini-4-5";
  const modelAttempts: string[] = [];
  let freeModelUnavailable = false;
  let freeModelFailureStatus = 503;
  let keyLookups = 0;
  let keyUsage = 0;
  let keyLimitRemaining = 100;
  let keyLimitReset: string | null = null;
  const catalog = [
    {
      id: freeModelId,
      pricing: { prompt: "0", completion: "0" },
      supported_parameters: ["tools"],
      context_length: 65_536,
      top_provider: { max_completion_tokens: 4_096 },
    },
    {
      id: paidModelId,
      pricing: { prompt: "0.00000001", completion: "0.00000004" },
      supported_parameters: ["tools"],
      context_length: 65_536,
      top_provider: { max_completion_tokens: 4_096 },
    },
  ];

  globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/models")) {
      return new Response(JSON.stringify({ data: catalog }));
    }
    if (url.pathname.endsWith("/key")) {
      keyLookups += 1;
      return new Response(JSON.stringify({
        data: {
          limit: 100,
          limit_remaining: keyLimitRemaining,
          limit_reset: keyLimitReset,
          usage: keyUsage,
        },
      }));
    }
    if (url.pathname.endsWith("/chat/completions")) {
      const body = JSON.parse(String(init?.body)) as { model: string };
      modelAttempts.push(body.model);
      if (body.model === freeModelId && freeModelUnavailable) {
        return new Response(JSON.stringify({ error: "temporarily unavailable" }), { status: freeModelFailureStatus });
      }
      return new Response(JSON.stringify({
        choices: [{ message: { content: body.model === paidModelId
          ? "Avela is fictional; its tickets are only a demo."
          : "Here is a helpful travel response." } }],
        usage: { cost: body.model === paidModelId ? 0.0001 : 0 },
      }));
    }
    return new Response("Not found", { status: 404 });
  }) as typeof fetch;

  const freeSuccess = await requestAssistant("Suggest a warm destination.");
  assert.equal(freeSuccess.status, 200);
  assert.deepEqual(modelAttempts, [freeModelId]);
  assert.equal(keyLookups, 0);

  freeModelUnavailable = true;
  const faqMiss = await requestAssistant("Is Avela Airways a real airline?");
  assert.equal(faqMiss.status, 200);
  assert.match(String(faqMiss.body.reply), /fictional/i);
  assert.equal(modelAttempts.at(-1), paidModelId);
  assert.equal(keyLookups, 1);

  const attemptsAfterPaidFaq = modelAttempts.length;
  const keyLookupsAfterPaidFaq = keyLookups;
  const faqCacheHit = await requestAssistant("Does Avela Airways exist!");
  assert.equal(faqCacheHit.status, 200);
  assert.equal(faqCacheHit.body.reply, faqMiss.body.reply);
  assert.equal(modelAttempts.length, attemptsAfterPaidFaq);
  assert.equal(keyLookups, keyLookupsAfterPaidFaq);

  keyUsage = 100;
  keyLimitRemaining = 0;
  const capBlocked = await requestAssistant("Can you suggest a warm city?");
  assert.equal(capBlocked.status, 503);
  assert.match(String(capBlocked.body.error), /\$100/);
  assert.equal(modelAttempts.filter((model) => model === paidModelId).length, 1);
  assert.equal(keyLookups, 2);

  keyUsage = 0;
  keyLimitRemaining = 100;
  keyLimitReset = "monthly";
  const resettingCapBlocked = await requestAssistant("Can you recommend another warm place?");
  assert.equal(resettingCapBlocked.status, 503);
  assert.match(String(resettingCapBlocked.body.error), /non-resetting/i);
  assert.equal(modelAttempts.filter((model) => model === paidModelId).length, 1);
  assert.equal(keyLookups, 3);

  freeModelFailureStatus = 401;
  const authFailure = await requestAssistant("Another uncached travel question.");
  assert.equal(authFailure.status, 503);
  assert.match(String(authFailure.body.error), /rejected its saved connection/i);
  assert.equal(modelAttempts.filter((model) => model === paidModelId).length, 1);
  assert.equal(keyLookups, 3);
});
