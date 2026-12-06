import { Router, type IRouter } from "express";
import {
  GetDestinationWeatherQueryParams,
  GetRealFaresQueryParams,
  SendAssistantMessageBody,
  SendAssistantMessageResponse,
} from "@workspace/api-zod";
import { knownAirport } from "../lib/travel-airports";
import { realFares } from "../lib/travel-fares";
import { destinationWeather } from "../lib/travel-weather";
import { TravelError } from "../lib/travel-provider";
import { FaqReplyCache, matchStandaloneFaq, type FaqIntent } from "../lib/assistant-faq-cache";
import {
  FreeModelCooldowns,
  parseRetryAfterMs,
  retryAfterMsOf,
  runWithFreeModelFallback,
  statusOf,
} from "../lib/assistant-model-cooldowns";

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
type FareOption = Awaited<ReturnType<typeof realFares>>["offers"][number];
type ToolResult = { content: string; source?: Source; fareOptions?: FareOption[] };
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
Use search_real_fares whenever the visitor asks for real ticket prices or availability. The server fetches and validates fare data through its travel API, then sends the result back in this conversation before you answer. Use get_destination_weather whenever they ask about current or upcoming weather; the server likewise fetches the shared weather API result and sends it back before you answer. Ask a brief clarifying question when required route, date, or destination information is missing.
Never invent fares, availability, weather, reservations, or ticket details. Real fare results are cached indicative results from the provider and may be outdated; explain that users must verify the current offer with the provider. If the fare search tool says it is not configured or returns no data, say so plainly and direct visitors to the regular flight search page if useful. Never substitute fictional demo fares for real prices.
When fare results are returned, compare the listed choices by price and stops, identify the lowest listed option, and explain trade-offs simply. Do not invent flight duration, baggage, taxes, or other details not in the API result.
You may guide visitors through the site's virtual reservation flow after they choose a returned fare. Keep passenger names, dates of birth, email and phone in the booking form, not chat. A virtual reservation is saved only in this browser and never books with the airline or issues a real ticket.
Weather forecasts only cover the dates returned by the weather tool. If no weather data is returned, explain that rather than guessing.
Never claim to book, reserve, cancel, or issue a real ticket. You may guide the user through the site's local virtual demo reservation, but be explicit that it does not contact an airline or issue a real ticket. Never ask for passenger names, payment details, or other sensitive personal information. You can explain the website and discuss trip ideas, but only factual live flight/weather claims may come from tools.`;

const tools = [
  {
    type: "function",
    function: {
      name: "search_real_fares",
      description:
        "Ask the server to fetch validated, cached fares from the shared travel API for a route and date. The server returns the fare data to you to explain; never access a provider directly. These are indicative fares, not a live guarantee or Avela booking.",
      parameters: {
        type: "object",
        properties: {
          origin: { type: "string", description: "Avela airport code such as LHR, LIS, or JFK." },
          destination: { type: "string", description: "Avela airport code such as LIS, RAK, or KIX." },
          departureDate: { type: "string", description: "Departure date in YYYY-MM-DD format." },
          returnDate: { type: "string", description: "Optional return date in YYYY-MM-DD format." },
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
const modelCooldowns = new FreeModelCooldowns();
const requestTimes = new Map<string, number[]>();
const faqReplyCache = new FaqReplyCache();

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
  includeTools = true,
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
      ...(includeTools ? { tools } : {}),
      max_tokens: 1600,
    }),
    signal: AbortSignal.timeout(20_000),
  });

  if (!response.ok) {
    const error = new Error("OpenRouter model request failed") as Error & {
      status?: number;
      retryAfterMs?: number;
    };
    error.status = response.status;
    const retryAfterMs = parseRetryAfterMs(response.headers.get("retry-after"));
    if (retryAfterMs !== undefined) error.retryAfterMs = retryAfterMs;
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

async function getWeather(airportCode: unknown, days: unknown) {
  if (typeof airportCode !== "string" || !knownAirport(airportCode.toUpperCase())) {
    return { available: false, message: "That airport is not in Avela's supported destinations." };
  }
  const airport = airports[airportCode.toUpperCase()];
  const forecastDays =
    typeof days === "number" && Number.isInteger(days) ? Math.max(1, Math.min(7, days)) : 7;
  const query = GetDestinationWeatherQueryParams.safeParse({
    airport: airport.code,
    units: "celsius",
  });
  if (!query.success) {
    return { available: false, message: "Choose a supported destination for the weather lookup." };
  }
  try {
    const result = await destinationWeather(query.data.airport, query.data.units);
    return {
      available: true,
      city: airport.city,
      ...result,
      days: result.days.slice(0, forecastDays),
      attribution: "Open-Meteo",
    };
  } catch (error) {
    return {
      available: false,
      message: error instanceof TravelError ? error.message : "Weather data is temporarily unavailable.",
    };
  }
}

async function searchRealFares(args: Record<string, unknown>) {
  const origin = typeof args.origin === "string" ? args.origin.toUpperCase() : "";
  const destination = typeof args.destination === "string" ? args.destination.toUpperCase() : "";
  const departureDate = args.departureDate;
  const returnDate = args.returnDate;

  if (!knownAirport(origin) || !knownAirport(destination) || origin === destination) {
    return { available: false, message: "Choose two different supported Avela airport codes." };
  }
  if (!validateRouteDate(departureDate)) {
    return { available: false, message: "The departure date must be a valid date within 330 days." };
  }
  if (returnDate !== undefined && (!validateRouteDate(returnDate) || returnDate < departureDate)) {
    return { available: false, message: "The return date must follow the departure date and be within 330 days." };
  }
  const query = GetRealFaresQueryParams.safeParse({
    from: origin,
    to: destination,
    depart: departureDate,
    ...(typeof returnDate === "string" ? { ret: returnDate } : {}),
    adults: 1,
    children: 0,
    cabin: "economy",
  });
  if (!query.success) {
    return {
      available: false,
      message: "The fare request is not valid for the supported one-adult economy search.",
    };
  }
  try {
    const result = await realFares(query.data);
    return {
      available: result.offers.length > 0,
      ...result,
      offers: result.offers.slice(0, 5),
      ...(result.offers.length === 0 ? { message: "No cached fares were found for those dates." } : {}),
    };
  } catch (error) {
    return {
      available: false,
      message: error instanceof TravelError ? error.message : "Fare data is temporarily unavailable.",
    };
  }
}

async function runTool(call: ToolCall): Promise<ToolResult> {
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
    const fareOptions = "offers" in result ? result.offers : [];
    return {
      content: JSON.stringify(result),
      ...(fareOptions.length ? { fareOptions } : {}),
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
  const status = statusOf(error);
  if (status !== undefined) return status === 404 || status === 408 || status === 429 || status >= 500;
  return error instanceof Error;
}

function safeReply(value: unknown) {
  if (typeof value !== "string") return "";
  const reply = value.trim();
  return reply.length > 5600 ? `${reply.slice(0, 5599).trimEnd()}…` : reply;
}

async function createReply(
  messages: ChatMessage[],
  apiKey: string,
  faqIntent?: FaqIntent,
): Promise<{ reply: string; sources: Source[]; fareOptions?: FareOption[] }> {
  if (faqIntent) {
    const reply = await faqReplyCache.getOrLoad(faqIntent, async () => {
      const candidates = await getFreeToolModels();
      return runWithFreeModelFallback(
        candidates,
        modelCooldowns,
        async (model) => {
          const language = faqIntent.language === "ar" ? "Arabic" : "English";
          const faqPrompt = `You are Ask Avela, the travel assistant for a fictional airline demo. Answer this one standalone website FAQ in ${language}, using only the verified facts below. Do not use outside knowledge, make up policies, or provide live fares or weather. Be warm and concise, in at most three sentences. If the facts do not answer the question, say so plainly.

Verified facts: ${faqIntent.facts}`;
          const message = await callModel(
            model,
            [
              { role: "system", content: faqPrompt },
              { role: "user", content: faqIntent.question },
            ],
            apiKey,
            false,
          );
          if (message.tool_calls?.length) {
            throw new Error("FAQ response unexpectedly requested a travel-data tool");
          }
          const answer = safeReply(message.content);
          if (!answer) throw new Error("The free model returned an empty FAQ reply");
          return answer;
        },
        canTryAnotherModel,
      );
    });
    return SendAssistantMessageResponse.parse({ reply, sources: [] });
  }

  const candidates = await getFreeToolModels();
  return runWithFreeModelFallback(
    candidates,
    modelCooldowns,
    async (model) => {
      const thread: Array<Record<string, unknown>> = [
        { role: "system", content: systemPrompt },
        ...messages.map((message) => ({ role: message.role, content: message.content })),
      ];
      const first = await callModel(model, thread, apiKey);
      const toolCalls = Array.isArray(first.tool_calls) ? first.tool_calls.slice(0, 3) : [];
      const sources: Source[] = [];
      const fareOptions: FareOption[] = [];

      if (toolCalls.length > 0) {
        thread.push({
          role: "assistant",
          content: first.content ?? null,
          tool_calls: toolCalls,
        });
        for (const call of toolCalls) {
          const result = await runTool(call);
          if (result.fareOptions) fareOptions.push(...result.fareOptions);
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
        const reply = safeReply(finalMessage.content);
        if (!reply) throw new Error("The free model returned an empty reply");
        return SendAssistantMessageResponse.parse({
          reply,
          sources,
          ...(fareOptions.length ? { fareOptions } : {}),
        });
      }

      const reply = safeReply(first.content);
      if (!reply) throw new Error("The free model returned an empty reply");
      return SendAssistantMessageResponse.parse({ reply, sources });
    },
    canTryAnotherModel,
  );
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
    res.status(400).json({ error: "Send up to 10 recent messages, with assistant replies up to 6,000 characters." });
    return;
  }
  if (parsed.data.messages.some((message) => message.role === "user" && message.content.length > 1200)) {
    res.status(400).json({ error: "User messages must be 1,200 characters or fewer." });
    return;
  }
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  if (!withinRateLimit(ip)) {
    res.setHeader("Retry-After", "60");
    res.status(429).json({ error: "Too many messages at once. Please wait a minute and try again." });
    return;
  }
  const latestMessage = parsed.data.messages[parsed.data.messages.length - 1];
  const faqIntent =
    parsed.data.messages.length === 1 && latestMessage.role === "user"
      ? matchStandaloneFaq(latestMessage.content)
      : undefined;
  const cachedFaqReply = faqIntent ? faqReplyCache.get(faqIntent) : undefined;
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey && cachedFaqReply === undefined) {
    res.status(503).json({ error: "The travel assistant is not configured yet." });
    return;
  }

  try {
    const result = cachedFaqReply === undefined
      ? await createReply(parsed.data.messages, apiKey!, faqIntent)
      : SendAssistantMessageResponse.parse({ reply: cachedFaqReply, sources: [] });
    res.json(SendAssistantMessageResponse.parse(result));
  } catch (error) {
    const status = statusOf(error);
    const retryAfterMs = retryAfterMsOf(error);
    if (status === 404) modelCache = undefined;
    if (status === 401 || status === 403) {
      req.log.error({ upstreamStatus: status }, "OpenRouter rejected the configured key");
    } else {
      req.log.warn(
        { upstreamStatus: status, retryAfterSeconds: retryAfterMs && Math.ceil(retryAfterMs / 1_000) },
        "All eligible free assistant models failed",
      );
    }
    if (retryAfterMs !== undefined) {
      res.setHeader("Retry-After", String(Math.ceil(retryAfterMs / 1_000)));
    }
    res.status(503).json({
      error: status === 401 || status === 403
        ? "The AI service rejected its saved connection. The site owner needs to check the OpenRouter setup."
        : status === 429
          ? "Ask Avela’s free models are rate-limited. Retry when the countdown ends. No paid model was used."
          : "Ask Avela’s free models are temporarily unavailable. Try again later. No paid model was used.",
    });
  }
});

export default router;
