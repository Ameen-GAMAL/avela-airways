import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { readFile } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import app from "../app";
import type { GetRealFaresParams } from "@workspace/api-zod";
import { realFares } from "./travel-fares";
import { TravelError } from "./travel-provider";

const originalFetch = globalThis.fetch;
const originalToken = process.env.TRAVELPAYOUTS_TOKEN;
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
  if (originalToken === undefined) delete process.env.TRAVELPAYOUTS_TOKEN;
  else process.env.TRAVELPAYOUTS_TOKEN = originalToken;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalToken === undefined) delete process.env.TRAVELPAYOUTS_TOKEN;
  else process.env.TRAVELPAYOUTS_TOKEN = originalToken;
});

type UpstreamReply = { status?: number; body: unknown; headers?: Record<string, string> };
type FetchCall = { url: URL; headers: Headers };

function mockProvider(handler: (url: URL, headers: Headers) => UpstreamReply) {
  const calls: FetchCall[] = [];
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = new URL(String(input));
    const headers = new Headers(init?.headers);
    calls.push({ url, headers });
    if (url.pathname.endsWith("/airlines.json")) {
      return new Response(JSON.stringify([{ code: "XY", name: "Example Airways" }]));
    }
    const reply = handler(url, headers);
    const body = typeof reply.body === "string" ? reply.body : JSON.stringify(reply.body);
    return new Response(body, { status: reply.status ?? 200, headers: reply.headers });
  }) as typeof fetch;
  return calls;
}

function dayFromNow(days: number) {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

function query(depart = dayFromNow(35)): GetRealFaresParams {
  return { from: "LHR", to: "JFK", depart, adults: 1, children: 0, cabin: "economy" };
}

function offer(depart: string, fields: Record<string, unknown> = {}) {
  return {
    origin_airport: "LHR",
    destination_airport: "JFK",
    departure_at: `${depart}T10:30:00Z`,
    price: 245.75,
    airline: "XY",
    flight_number: 42,
    transfers: 0,
    link: "/search/LHRJFK",
    ...fields,
  };
}

function providerBody(data: unknown[], currency = "USD") {
  return { success: true, currency, data };
}

function request(path: string) {
  return new Promise<{ status: number; body: Record<string, unknown> }>((resolve, reject) => {
    const req = http.request({ hostname: "127.0.0.1", port, path, method: "GET" }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => {
        try {
          resolve({
            status: res.statusCode ?? 0,
            body: JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>,
          });
        } catch (error) {
          reject(error);
        }
      });
    });
    req.on("error", reject);
    req.end();
  });
}

function farePath(params: Partial<GetRealFaresParams> = {}) {
  const values = { ...query(), ...params };
  return `/api/travel/fares?${new URLSearchParams({
    from: values.from,
    to: values.to,
    depart: values.depart,
    ...(values.ret ? { ret: values.ret } : {}),
    adults: String(values.adults),
    children: String(values.children),
    cabin: values.cabin,
  })}`;
}

test("returns one-way fares in the provider currency and reuses the cache", async () => {
  const token = "test-token-never-returned";
  process.env.TRAVELPAYOUTS_TOKEN = token;
  const params = query(dayFromNow(39));
  const calls = mockProvider((url) => {
    assert.equal(url.searchParams.get("currency"), "eur");
    assert.equal(url.searchParams.get("one_way"), "true");
    return { body: providerBody([offer(params.depart)]) };
  });

  const first = await realFares(params);
  const second = await realFares(params);

  assert.deepEqual(second, first);
  assert.equal(first.offers.length, 1);
  assert.equal(first.offers[0].price, 245.75);
  assert.equal(first.offers[0].currency, "USD");
  assert.equal(first.offers[0].returnAt, null);
  assert.equal(first.offers[0].airlineName, "Example Airways");
  assert.equal(first.offers[0].url, "https://www.aviasales.com/search/LHRJFK");
  assert.equal(calls.filter((call) => call.url.pathname.endsWith("/prices_for_dates")).length, 1);
  assert.equal(calls.find((call) => call.url.pathname.endsWith("/prices_for_dates"))?.headers.get("x-access-token"), token);
  assert.equal(JSON.stringify(first).includes(token), false);
});

test("supports return fares and a valid empty provider response", async () => {
  process.env.TRAVELPAYOUTS_TOKEN = "test-token";
  const outbound = dayFromNow(46);
  const inbound = dayFromNow(53);
  const calls = mockProvider((url) => {
    if (url.searchParams.get("departure_at") === outbound) {
      assert.equal(url.searchParams.get("one_way"), "false");
      assert.equal(url.searchParams.get("return_at"), inbound);
      return { body: providerBody([offer(outbound, { return_at: `${inbound}T15:00:00Z` })]) };
    }
    return { body: providerBody([]) };
  });

  const returned = await realFares({ ...query(outbound), ret: inbound });
  const empty = await realFares(query(dayFromNow(61)));

  assert.equal(returned.offers.length, 1);
  assert.equal(returned.offers[0].returnAt, `${inbound}T15:00:00Z`);
  assert.equal(empty.offers.length, 0);
  assert.equal(calls.filter((call) => call.url.pathname.endsWith("/prices_for_dates")).length, 2);
});

test("drops offers whose airport or travel date differs from the requested itinerary", async () => {
  process.env.TRAVELPAYOUTS_TOKEN = "test-token";
  const params = query(dayFromNow(68));
  mockProvider(() => ({
    body: providerBody([
      offer(params.depart, { origin_airport: "CDG" }),
      offer(dayFromNow(69)),
    ]),
  }));

  const result = await realFares(params);
  assert.deepEqual(result.offers, []);

  const outbound = dayFromNow(76);
  const inbound = dayFromNow(83);
  mockProvider(() => ({
    body: providerBody([offer(outbound, { return_at: `${dayFromNow(84)}T10:00:00Z` })]),
  }));
  const returnResult = await realFares({ ...query(outbound), ret: inbound });
  assert.deepEqual(returnResult.offers, []);
});

test("rejects unknown airports and invalid calendar dates before contacting the provider", async () => {
  process.env.TRAVELPAYOUTS_TOKEN = "test-token";
  const calls = mockProvider(() => ({ body: providerBody([]) }));

  const airport = await request(farePath({ from: "ZZZ", depart: dayFromNow(75) }));
  const date = await request(farePath({ depart: "2027-02-30" }));

  assert.equal(airport.status, 400);
  assert.equal(airport.body.code, "invalid_input");
  assert.equal(date.status, 400);
  assert.equal(date.body.code, "invalid_input");
  assert.equal(calls.length, 0);
});

test("explains unsupported passenger and cabin searches without contacting the provider", async () => {
  process.env.TRAVELPAYOUTS_TOKEN = "test-token";
  const calls = mockProvider(() => ({ body: providerBody([]) }));

  const passengers = await request(farePath({ depart: dayFromNow(78), adults: 2 }));
  const cabin = await request(farePath({ depart: dayFromNow(79), cabin: "business" }));

  assert.equal(passengers.status, 400);
  assert.equal(passengers.body.code, "unsupported_query");
  assert.equal(cabin.status, 400);
  assert.equal(cabin.body.code, "unsupported_query");
  assert.equal(calls.length, 0);
});

test("rejects unknown airlines and unsafe provider links without returning credentials", async () => {
  const token = "private-test-token";
  process.env.TRAVELPAYOUTS_TOKEN = token;
  const params = query(dayFromNow(82));
  const cases = [
    { airline: "ZZ" },
    { link: "/search/../outside" },
    { link: "//attacker.example/search/result" },
  ];

  for (let index = 0; index < cases.length; index++) {
    mockProvider((url) => {
      if (url.pathname.endsWith("/airlines.json")) {
        return { body: [{ code: "XY", name: "Example Airways" }] };
      }
      return { body: providerBody([offer(url.searchParams.get("departure_at")!, cases[index])]) };
    });
    await assert.rejects(realFares({ ...params, depart: dayFromNow(82 + index) }), (error: unknown) => {
      assert.ok(error instanceof TravelError);
      assert.equal(error.code, "provider_error");
      assert.equal(JSON.stringify(error).includes(token), false);
      return true;
    });
    globalThis.fetch = originalFetch;
  }
});

test("reports missing credentials without making an upstream request", async () => {
  delete process.env.TRAVELPAYOUTS_TOKEN;
  const calls = mockProvider(() => ({ body: providerBody([]) }));
  const response = await request(farePath({ depart: dayFromNow(92) }));

  assert.equal(response.status, 503);
  assert.equal(response.body.code, "missing_credentials");
  assert.equal(calls.length, 0);
});

test("hides provider authorization details when the provider denies access", async () => {
  const token = "private-authorization-value";
  process.env.TRAVELPAYOUTS_TOKEN = token;
  mockProvider(() => ({ status: 401, body: { error: token } }));

  const response = await request(farePath({ depart: dayFromNow(99) }));
  assert.equal(response.status, 503);
  assert.equal(response.body.code, "missing_credentials");
  assert.equal(JSON.stringify(response.body).includes(token), false);
});

test("converts provider failures into safe errors and honors upstream rate limits", async () => {
  process.env.TRAVELPAYOUTS_TOKEN = "test-token";
  const failedParams = query(dayFromNow(106));
  mockProvider(() => ({ status: 503, body: { message: "upstream details" } }));
  await assert.rejects(realFares(failedParams), (error: unknown) => {
    assert.ok(error instanceof TravelError);
    assert.equal(error.code, "provider_error");
    assert.equal(error.message.includes("upstream details"), false);
    return true;
  });

  const limitedParams = query(dayFromNow(113));
  let providerCalls = 0;
  mockProvider(() => {
    providerCalls++;
    return { status: 429, headers: { "retry-after": "120" }, body: { message: "slow down" } };
  });
  await assert.rejects(realFares(limitedParams), (error: unknown) => {
    assert.ok(error instanceof TravelError);
    assert.equal(error.code, "rate_limit");
    assert.equal(error.retryAfter, 120);
    return true;
  });
  await assert.rejects(realFares(query(dayFromNow(120))), (error: unknown) => {
    assert.ok(error instanceof TravelError);
    assert.equal(error.code, "rate_limit");
    return true;
  });
  assert.equal(providerCalls, 1);
});

test("connects real fare offers to browser-only virtual reservations", async () => {
  const component = await readFile(new URL("../../../avela-airways/src/components/real-fares.tsx", import.meta.url), "utf8");
  const storage = await readFile(new URL("../../../avela-airways/src/lib/storage.ts", import.meta.url), "utf8");
  const booking = await readFile(new URL("../../../avela-airways/src/pages/booking.tsx", import.meta.url), "utf8");
  const ticket = await readFile(new URL("../../../avela-airways/src/pages/ticket.tsx", import.meta.url), "utf8");

  assert.match(component, /href=\{o\.url\} target="_blank" rel="noopener noreferrer nofollow"/);
  assert.match(component, /Save as virtual reservation/);
  assert.match(component, /saveFareDraft\(offer\)/);
  assert.match(component, /setLocation\("\/booking"\)/);
  assert.match(storage, /export function saveFareDraft\(fareOffer: RealFare\)/);
  assert.match(storage, /source: "real-fare"/);
  assert.match(booking, /Saving records this virtual reservation in this browser only/);
  assert.match(booking, /source: isVirtualFare \? "real-fare" : "demo"/);
  assert.match(ticket, /Simulated test details/);
  assert.match(ticket, /data-testid="text-virtual-seat"/);
  assert.match(ticket, /data-testid="text-virtual-gate"/);
  assert.match(ticket, /data-testid="text-virtual-boarding-time"/);
  assert.match(ticket, /<Barcode value=\{barcodeValue\}/);
});
