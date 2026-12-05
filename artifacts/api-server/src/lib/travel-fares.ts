import { GetRealFaresResponse, type GetRealFaresParams } from "@workspace/api-zod";
import { cached, providerJson, record, TravelError } from "./travel-provider";

async function airlineNames() {
  return cached("airline-names", 24 * 60 * 60_000, async () => {
    const raw = await providerJson(new URL("https://api.travelpayouts.com/data/en/airlines.json"), "airlines");
    if (!Array.isArray(raw)) throw new TravelError(502, "provider_error", "Airline details are unavailable. Please retry.");
    const names = new Map<string, string>();
    for (const value of raw) {
      const airline = record(value);
      if (typeof airline.code === "string" && typeof airline.name === "string" && airline.name.trim()) names.set(airline.code, airline.name);
    }
    if (!names.size) throw new TravelError(502, "provider_error", "Airline names are unavailable. Please retry.");
    return names;
  });
}

export async function realFares(query: GetRealFaresParams) {
  const token = process.env.TRAVELPAYOUTS_TOKEN;
  if (!token) throw new TravelError(503, "missing_credentials", "Real fare comparisons are not connected yet. The site owner needs a free Travelpayouts Data API token. No demo prices have been substituted.", 0);
  return cached(`fares:${query.from}:${query.to}:${query.depart}:${query.ret ?? "oneway"}`, 15 * 60_000, async () => {
    const url = new URL("https://api.travelpayouts.com/aviasales/v3/prices_for_dates");
    url.search = new URLSearchParams({
      origin: query.from, destination: query.to, departure_at: query.depart,
      ...(query.ret ? { return_at: query.ret } : {}), one_way: String(!query.ret),
      sorting: "price", direct: "false", currency: "eur", limit: "30", page: "1",
    }).toString();
    const raw = record(await providerJson(url, "fares", token));
    if (raw.success !== true || !Array.isArray(raw.data) || typeof raw.currency !== "string" || !/^[a-z]{3}$/i.test(raw.currency)) {
      throw new TravelError(502, "provider_error", "Aviasales could not supply usable fare data. Please retry.");
    }
    const currency = raw.currency.toUpperCase();
    const names = raw.data.length ? await airlineNames() : new Map<string, string>();
    const offers = raw.data.flatMap((value) => {
      const f = record(value);
      // City-level alternatives and dates must not masquerade as the selected airports/dates.
      const origin = f.origin_airport ?? f.origin;
      const destination = f.destination_airport ?? f.destination;
      if (origin !== query.from || destination !== query.to || typeof f.departure_at !== "string" ||
        f.departure_at.slice(0, 10) !== query.depart || !Number.isFinite(Date.parse(f.departure_at)) ||
        (query.ret ? typeof f.return_at !== "string" || f.return_at.slice(0, 10) !== query.ret || !Number.isFinite(Date.parse(f.return_at)) : !!f.return_at)) return [];
      if (typeof f.price !== "number" || !Number.isFinite(f.price) || f.price <= 0 ||
        typeof f.airline !== "string" || !names.has(f.airline) ||
        !["string", "number"].includes(typeof f.flight_number) ||
        !Number.isInteger(f.transfers) || (f.transfers as number) < 0 ||
        typeof f.link !== "string" || !f.link.startsWith("/search/")) {
        throw new TravelError(502, "provider_error", "Aviasales returned incomplete flight details. Please retry.");
      }
      const link = new URL(f.link, "https://www.aviasales.com");
      if (link.origin !== "https://www.aviasales.com" || !link.pathname.startsWith("/search/") || link.username || link.password) throw new TravelError(502, "provider_error", "The fare provider returned an unsafe link. Please retry.");
      // No affiliate marker, currency conversion, taxes, cabin or passenger multipliers.
      return [{
        airlineName: names.get(f.airline)!, airlineCode: f.airline, flightNumber: String(f.flight_number),
        origin, destination, departureAt: f.departure_at, returnAt: query.ret ? f.return_at : null,
        price: f.price, currency, transfers: f.transfers, url: link.href,
      }];
    });
    return GetRealFaresResponse.parse({
      source: "Aviasales / Travelpayouts Data API", retrievedAt: new Date().toISOString(),
      notice: "Cached indicative fares found by Aviasales users in the last 48 hours, not live guaranteed quotes. One adult; price covers the displayed one-way or return itinerary. Provider currency preserved. Cabin, baggage and tax breakdown are not verified. Original discovery time is not supplied. Check current availability and final terms on Aviasales. No Avela ticket or reservation can be created.",
      offers,
    });
  });
}
