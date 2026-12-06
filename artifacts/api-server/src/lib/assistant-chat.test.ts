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

function requestAssistant() {
  return new Promise<{
    status: number;
    retryAfter: string | undefined;
    body: Record<string, unknown>;
  }>((resolve, reject) => {
    const body = JSON.stringify({ messages: [{ role: "user", content: "Suggest a trip." }] });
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
              retryAfter: response.headers["retry-after"],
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

test("falls back to a free model and returns provider cooldowns without repeating futile calls", async () => {
  process.env.OPENROUTER_API_KEY = "test-openrouter-key";
  const attemptedModels: string[] = [];
  let secondModelIsLimited = false;
  const catalog = [
    {
      id: "first:free",
      pricing: { prompt: "0", completion: "0" },
      supported_parameters: ["tools"],
    },
    {
      id: "second:free",
      pricing: { prompt: "0", completion: "0" },
      supported_parameters: ["tools"],
    },
    {
      id: "paid-model",
      pricing: { prompt: "1", completion: "1" },
      supported_parameters: ["tools"],
    },
  ];

  globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/models")) {
      return new Response(JSON.stringify({ data: catalog }));
    }
    if (url.pathname.endsWith("/chat/completions")) {
      const body = JSON.parse(String(init?.body)) as { model: string };
      attemptedModels.push(body.model);
      if (body.model === "first:free") {
        return new Response(JSON.stringify({ error: "rate limited" }), {
          status: 429,
          headers: { "retry-after": "30" },
        });
      }
      if (secondModelIsLimited) {
        return new Response(JSON.stringify({ error: "rate limited" }), {
          status: 429,
          headers: { "retry-after": "45" },
        });
      }
      return new Response(JSON.stringify({
        choices: [{ message: { content: "Here is a useful trip idea." } }],
      }));
    }
    return new Response("Not found", { status: 404 });
  }) as typeof fetch;

  const fallbackResponse = await requestAssistant();
  assert.equal(fallbackResponse.status, 200);
  assert.equal(fallbackResponse.body.reply, "Here is a useful trip idea.");
  assert.deepEqual(attemptedModels, ["first:free", "second:free"]);

  secondModelIsLimited = true;
  const limitedResponse = await requestAssistant();
  assert.equal(limitedResponse.status, 503);
  assert.ok(Number(limitedResponse.retryAfter) > 0 && Number(limitedResponse.retryAfter) <= 30);
  assert.match(String(limitedResponse.body.error), /rate-limited/i);
  assert.deepEqual(attemptedModels, ["first:free", "second:free", "second:free"]);

  const beforeCooldownRetry = attemptedModels.length;
  const cooldownResponse = await requestAssistant();
  assert.equal(cooldownResponse.status, 503);
  assert.ok(Number(cooldownResponse.retryAfter) > 0);
  assert.match(String(cooldownResponse.body.error), /countdown/i);
  assert.equal(attemptedModels.length, beforeCooldownRetry);
  assert.equal(attemptedModels.includes("paid-model"), false);
});
