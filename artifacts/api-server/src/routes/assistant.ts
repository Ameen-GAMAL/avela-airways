import { Router, type IRouter } from "express";
import {
  SendAssistantMessageBody,
  SendAssistantMessageResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

type Airport = { code: string; city: string; latitude: number; longitude: number };
type ChatMessage = { role: "user" | "assistant"; content: string };
type Source = {
  kind: "flights" | "weather";
  label: string;
  url: string | null;
  retrievedAt: string | null;
};
type FreeModel = {
  id: string;
  pricing?: { prompt?: string; completion?: string };
  supported_parameters?: string[];
};
type ToolCall = {
  id: string;
  function: { name: string; arguments: string };
};
type ModelMessage = {
  role?: string;
  content?: string | null;
  tool_calls?: ToolCall[];
};

const airports: Record<string, Airport> = {
  LIS: { code: "LIS", city: "Lisbon", latitude: 38.77, longitude: -9.13 },
  LHR: { code: "LHR", city: "London", latitude: 51.47, longitude: -0.45 },
  CDG: { code: "CDG", city: "Paris", latitude: 49, longitude: 2.55 },
  BCN: { code: "BCN", city: "Barcelona", latitude: 41.3, longitude: 2.08 },
  CPH: { code: "CPH", city: "Copenhagen", latitude: 55.6, longitude: 12.65 },
  KEF: { code: "KEF", city: "Reykjavik", latitude: 63.98, longitude: -22.6 },
  RAK: { code: "RAK", city: "Marrakech", latitude: 31.6, longitude: -8 },
  JFK: { code: "JFK", city: "New York", latitude: 40.64, longitude: -73.78 },
  YUL: { code: "YUL", city: "Montreal", latitude: 45.47, longitude: -73.74 },
  CPT: { code: "CPT", city: "Cape Town", latitude: -33.97, longitude: 18.6 },
  KIX: { code: "KIX", city: "Osaka / Kyoto", latitude: 34.43, longitude: 135.23 },
};

const systemPrompt = `You are Ask Avela, the travel assistant for Avela Airways, a fictional airline demo.
Be warm, concise, and useful. Do not use emojis.
Use search_real_fares whenever the visitor asks for real ticket prices or availability. Use get_destination_weather whenever they ask about current or upcoming weather. Ask a brief clarifying question when required route, date, or destination information is missing.
Never invent fares, availability, weather, reservations, or ticket details. Real fare results are cached indicative results from the provider and may be outdated; explain that users must verify the current offer with the provider. If the fare search tool says it is not configured or returns no data, say so plainly and direct visitors to the regular flight search page if useful. Never substitute fictional demo fares for real prices.
Weather forecasts only cover the dates returned by the weather tool. If no weather data is returned, explain that rather than guessing.
Never claim to book, reserve, cancel, or issue tickets. Never ask for passenger names, payment details, or other sensitive personal information. You can explain the website and discuss trip ideas, but only factual live flight/weather claims may come from tools.`;

const tools = [
  {
    type: "function",
    function: {
      name: "search_real_fares",
      description:
        "Search real, recently cached flight fares for a route and departure date. Use only when the visitor asks about flight prices or availability. These are indicative fares, not a live guarantee or Avela booking.",
      parameters: {
        type: "object",
        properties: {
          origin: { type: "string", description: "Avela airport code such as LHR, LIS, or JFK." },
          destination: { type: "string", description: "Avela airport code such as LIS, RAK, or KIX." },
          departureDate: { type: "string", description: "Departure date in YYYY-MM-DD format." },
          returnDate: { type: "string", description: "Optional return date in YYYY-MM-DD format." },
          currency: { type: "string", enum: ["EUR", "USD"] },
        },
        required: ["origin", "destination", "departureDate"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_destination_weather",
      description:
        "Get current conditions and up to 7 days of forecast for an Avela airport. Use when the visitor asks about weather or weather suitability.",
      parameters: {
        type: "object",
        properties: {
          airportCode: {
            type: "string",
            description: "Avela airport code such as LIS, RAK, or KIX.",
          },
          days: { type: "integer", minimum: 1, maximum: 7 },
        },
        required: ["airportCode"],
        additionalProperties: false,
      },
    },
  },
];

const preferredFreeModels = [
  "scaledown/toolcall:free",
  "recursive/flint-latest:free",
  "baidu/ernie-5.5-flash-preview:free",
  "google/gemma-4-31b-it:free",
];
let modelCache: { expiresAt: number; models: FreeModel[] } | undefined;
const weatherCache = new Map<string, { expiresAt: number; value: unknown }>();
const fareCache = new Map<string, { expiresAt: number; value: unknown }>();
const requestTimes = new Map<string, number[]>();

function isZeroPrice(value: string | undefined) {
  return value !== undefined && Number.isFinite(Number(value)) && Number(value) === 0;
}

async function getFreeToolModels(): Promise<FreeModel[]> {
  if (modelCache && modelCache.expiresAt > Date.now()) return modelCache.models;

  const response = await fetch("https://openrouter.ai/api/v1/models", {
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error("Model catalog unavailable");
  const payload = (await response.json()) as { data?: FreeModel[] };
  const available = (payload.data ?? []).filter(
    (model) =>
      model.id.endsWith(":free") &&
      isZeroPrice(model.pricing?.prompt) &&
      isZeroPrice(model.pricing?.completion) &&
      model.supported_parameters?.includes("tools"),
  );
  const rank = new Map(preferredFreeModels.map((id, index) => [id, index]));
  available.sort(
    (a, b) =>
      (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
      (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER),
  );
  modelCache = { expiresAt: Date.now() + 60_000, models: available };
  return available;
}

async function callModel(
  model: FreeModel,
  messages: Array<Record<string, unknown>>,
  apiKey: string,
) {
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: model.id,
      messages,
      tools,
      max_tokens: 8192,
    }),
    signal: AbortSignal.timeout(20_000),
  });

  if (!response.ok) {
    const error = new Error("OpenRouter model request failed") as Error & {
      status?: number;
    };
    error.status = response.status;
    throw error;
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: ModelMessage }>;
  };
  const message = payload.choices?.[0]?.message;
  if (!message) throw new Error("OpenRouter returned an empty response");
  return message;
}

function validateRouteDate(date: unknown): date is string {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return false;
  const todayUtc = new Date();
  todayUtc.setUTCHours(0, 0, 0, 0);
  const daysAhead = (parsed.getTime() - todayUtc.getTime()) / 86_400_000;
  return daysAhead >= 0 && daysAhead <= 330;
}

function cacheSet(
  cache: Map<string, { expiresAt: number; value: unknown }>,
  key: string,
  value: unknown,
) {
  if (cache.size >= 100) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, { expiresAt: Date.now() + 5 * 60_000, value });
}

async function getWeather(airportCode: unknown, days: unknown) {
  if (typeof airportCode !== "string" || !airports[airportCode.toUpperCase()]) {
    return { available: false, message: "That airport is not in Avela's supported destinations." };
  }
  const airport = airports[airportCode.toUpperCase()];
  const forecastDays =
    typeof days === "number" && Number.isInteger(days) ? Math.max(1, Math.min(7, days)) : 7;
  const cacheKey = `${airport.code}:${forecastDays}`;
  const cached = weatherCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({
    latitude: String(airport.latitude),
    longitude: String(airport.longitude),
    current:
      "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation,weather_code,wind_speed_10m",
    daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
    forecast_days: String(forecastDays),
    timezone: "auto",
  }).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) return { available: false, message: "Weather data is temporarily unavailable." };
  const data = (await response.json()) as Record<string, unknown>;
  const value = {
    available: true,
    city: airport.city,
    airportCode: airport.code,
    timezone: data.timezone,
    current: data.current,
    daily: data.daily,
    attribution: "Open-Meteo",
    forecastDays,
  };
  cacheSet(weatherCache, cacheKey, value);
  return value;
}

async function searchRealFares(args: Record<string, unknown>) {
  const origin = typeof args.origin === "string" ? args.origin.toUpperCase() : "";
  const destination = typeof args.destination === "string" ? args.destination.toUpperCase() : "";
  const departureDate = args.departureDate;
  const returnDate = args.returnDate;
  const currency = args.currency === "USD" ? "USD" : "EUR";

  if (!airports[origin] || !airports[destination] || origin === destination) {
    return { available: false, message: "Choose two different supported Avela airport codes." };
  }
  if (!validateRouteDate(departureDate)) {
    return { available: false, message: "The departure date must be a valid date within 330 days." };
  }
  if (returnDate !== undefined && (!validateRouteDate(returnDate) || returnDate < departureDate)) {
    return { available: false, message: "The return date must follow the departure date and be within 330 days." };
  }
  const token = process.env.TRAVELPAYOUTS_API_TOKEN;
  if (!token) {
    return {
      available: false,
      message:
        "Real fare search is not configured yet. Do not use fictional Avela prices as a substitute.",
    };
  }

  const cacheKey = JSON.stringify({ origin, destination, departureDate, returnDate, currency });
  const cached = fareCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const url = new URL("https://api.travelpayouts.com/aviasales/v3/prices_for_dates");
  url.search = new URLSearchParams({
    origin,
    destination,
    departure_at: departureDate,
    one_way: returnDate ? "false" : "true",
    currency,
    sorting: "price",
    limit: "5",
    page: "1",
  }).toString();
  if (typeof returnDate === "string") url.searchParams.set("return_at", returnDate);
  const response = await fetch(url, {
    headers: { "X-Access-Token": token },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) {
    return { available: false, message: "The fare provider could not return prices right now." };
  }
  const payload = (await response.json()) as { success?: boolean; data?: unknown };
  const offers = Array.isArray(payload.data)
    ? payload.data.slice(0, 5).map((offer) => {
        const fare = offer as Record<string, unknown>;
        return {
          airline: fare.airline,
          flightNumber: fare.flight_number,
          origin: fare.origin_airport ?? fare.origin,
          destination: fare.destination_airport ?? fare.destination,
          departureAt: fare.departure_at,
          returnAt: fare.return_at,
          transfers: fare.transfers,
          price: fare.price,
          currency: fare.currency ?? currency,
          providerLink:
            typeof fare.link === "string" && fare.link.startsWith("/")
              ? `https://www.aviasales.com${fare.link}`
              : "https://www.aviasales.com/",
        };
      })
    : [];
  const value = {
    available: Boolean(payload.success) && offers.length > 0,
    source: "Aviasales via Travelpayouts",
    priceScope: "Cached indicative fares found by recent searches; availability and final price can change.",
    retrievedAt: new Date().toISOString(),
    offers,
    ...(offers.length === 0 ? { message: "No cached fares were found for those dates." } : {}),
  };
  cacheSet(fareCache, cacheKey, value);
  return value;
}

async function runTool(call: ToolCall): Promise<{ content: string; source?: Source }> {
  let args: Record<string, unknown>;
  try {
    const parsed = JSON.parse(call.function.arguments);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Tool arguments must be an object");
    }
    args = parsed as Record<string, unknown>;
  } catch {
    return { content: JSON.stringify({ available: false, message: "The tool request was invalid." }) };
  }

  if (call.function.name === "get_destination_weather") {
    const result = await getWeather(args.airportCode, args.days);
    const airportCode =
      typeof args.airportCode === "string" ? args.airportCode.toUpperCase() : "";
    const airport = airports[airportCode];
    return {
      content: JSON.stringify(result),
      ...(result && typeof result === "object" && "available" in result && result.available
        ? {
            source: {
              kind: "weather" as const,
              label: `Open-Meteo weather · ${airport?.city ?? airportCode}`,
              url: "https://open-meteo.com/",
              retrievedAt: new Date().toISOString(),
            },
          }
        : {}),
    };
  }

  if (call.function.name === "search_real_fares") {
    const result = await searchRealFares(args);
    return {
      content: JSON.stringify(result),
      ...(result && typeof result === "object" && "available" in result && result.available
        ? {
            source: {
              kind: "flights" as const,
              label: "Cached fares · Aviasales / Travelpayouts",
              url: "https://www.aviasales.com/",
              retrievedAt: new Date().toISOString(),
            },
          }
        : {}),
    };
  }

  return { content: JSON.stringify({ available: false, message: "That tool is not available." }) };
}

function canTryAnotherModel(error: unknown) {
  if (error instanceof Error && "status" in error) {
    const status = (error as Error & { status?: number }).status;
    return status === 404 || status === 408 || status === 429 || (status ?? 0) >= 500;
  }
  return error instanceof Error;
}

async function createReply(
  messages: ChatMessage[],
  apiKey: string,
): Promise<{ reply: string; sources: Source[] }> {
  const candidates = (await getFreeToolModels()).slice(0, 5);
  if (candidates.length === 0) throw new Error("No verified free model with tool support is available");

  let lastError: unknown;
  for (const model of candidates) {
    try {
      const thread: Array<Record<string, unknown>> = [
        { role: "system", content: systemPrompt },
        ...messages.map((message) => ({ role: message.role, content: message.content })),
      ];
      const first = await callModel(model, thread, apiKey);
      const toolCalls = Array.isArray(first.tool_calls) ? first.tool_calls.slice(0, 3) : [];
      const sources: Source[] = [];

      if (toolCalls.length > 0) {
        thread.push({
          role: "assistant",
          content: first.content ?? null,
          tool_calls: toolCalls,
        });
        for (const call of toolCalls) {
          const result = await runTool(call);
          if (result.source && !sources.some((source) => source.kind === result.source?.kind)) {
            sources.push(result.source);
          }
          thread.push({
            role: "tool",
            tool_call_id: call.id,
            name: call.function.name,
            content: result.content,
          });
        }
        const finalMessage = await callModel(model, thread, apiKey);
        const reply = typeof finalMessage.content === "string" ? finalMessage.content.trim() : "";
        if (!reply) throw new Error("The free model returned an empty reply");
        return SendAssistantMessageResponse.parse({ reply, sources });
      }

      const reply = typeof first.content === "string" ? first.content.trim() : "";
      if (!reply) throw new Error("The free model returned an empty reply");
      return SendAssistantMessageResponse.parse({ reply, sources });
    } catch (error) {
      lastError = error;
      if (!canTryAnotherModel(error)) throw error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("All free models are unavailable");
}

function withinRateLimit(ip: string) {
  const now = Date.now();
  const recent = (requestTimes.get(ip) ?? []).filter((time) => now - time < 60_000);
  if (recent.length >= 6) return false;
  recent.push(now);
  requestTimes.set(ip, recent);
  if (requestTimes.size > 500) {
    for (const [key, times] of requestTimes) {
      if (times.length === 0 || now - times[times.length - 1] > 10 * 60_000) {
        requestTimes.delete(key);
      }
    }
  }
  return true;
}

router.post("/assistant/chat", async (req, res): Promise<void> => {
  const parsed = SendAssistantMessageBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Please send a valid message (up to 10 recent messages)." });
    return;
  }
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  if (!withinRateLimit(ip)) {
    res.status(429).json({ error: "Too many messages at once. Please wait a minute and try again." });
    return;
  }
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    res.status(503).json({ error: "The travel assistant is not configured yet." });
    return;
  }

  try {
    const result = await createReply(parsed.data.messages, apiKey);
    res.json(SendAssistantMessageResponse.parse(result));
  } catch (error) {
    const status = error && typeof error === "object" && "status" in error
      ? Number((error as { status?: unknown }).status)
      : undefined;
    if (status === 401 || status === 403) {
      req.log.error({ upstreamStatus: status }, "OpenRouter rejected the configured key");
    } else {
      req.log.warn({ upstreamStatus: status }, "All eligible free assistant models failed");
    }
    res.status(503).json({
      error:
        "Free AI models are busy or unavailable right now. Your message was not sent to a paid model; please try again shortly.",
    });
  }
});

export default router;
