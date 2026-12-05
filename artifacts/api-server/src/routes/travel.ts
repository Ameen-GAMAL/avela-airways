import { Router, type IRouter, type Response } from "express";
import { GetDestinationWeatherQueryParams, GetRealFaresQueryParams, type TravelProblem } from "@workspace/api-zod";
import { knownAirport } from "../lib/travel-airports";
import { TravelError, validDate } from "../lib/travel-provider";
import { destinationWeather } from "../lib/travel-weather";
import { realFares } from "../lib/travel-fares";

const router: IRouter = Router();
function respondError(res: Response, e: unknown) {
  const error = e instanceof TravelError ? e : new TravelError(502, "provider_error", "Travel data is temporarily unavailable. Please retry in a minute.");
  if (error.retryAfter > 0) res.setHeader("Retry-After", error.retryAfter);
  res.status(error.status).json({ error: error.message, code: error.code, retryAfter: error.retryAfter } satisfies TravelProblem);
}

router.get("/travel/weather", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const q = GetDestinationWeatherQueryParams.safeParse(req.query);
    if (!q.success || !knownAirport(q.data.airport)) throw new TravelError(400, "invalid_input", "Choose a supported destination and temperature units.", 0);
    res.json(await destinationWeather(q.data.airport, q.data.units));
  } catch (e) { respondError(res, e); }
});

router.get("/travel/fares", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const parsed = GetRealFaresQueryParams.safeParse(req.query);
    if (!parsed.success) throw new TravelError(400, "invalid_input", "Check the airports, dates, cabin and traveller counts.", 0);
    const q = parsed.data;
    const today = new Date().toISOString().slice(0, 10);
    const max = new Date(Date.now() + 330 * 86_400_000).toISOString().slice(0, 10);
    if (!knownAirport(q.from) || !knownAirport(q.to) || q.from === q.to ||
      !validDate(q.depart) || q.depart < today || q.depart > max ||
      (q.ret !== undefined && (!validDate(q.ret) || q.ret < q.depart || q.ret > max))) {
      throw new TravelError(400, "invalid_input", "Use different supported airports and valid travel dates within the next 330 days.", 0);
    }
    if (q.adults !== 1 || q.children !== 0 || q.cabin !== "economy") throw new TravelError(400, "unsupported_query", "Real comparisons support one adult and an economy search only. Cabin is not verified by this cached endpoint. No group, child or cabin price multipliers are applied.", 0);
    res.json(await realFares(q));
  } catch (e) { respondError(res, e); }
});

export default router;
