export type Airport = { code: string; city: string; country: string; name: string; lat: number; lon: number };

export const AIRPORTS: Airport[] = [
  { code: "LIS", city: "Lisbon", country: "Portugal", name: "Humberto Delgado", lat: 38.77, lon: -9.13 },
  { code: "LHR", city: "London", country: "United Kingdom", name: "Heathrow", lat: 51.47, lon: -0.45 },
  { code: "CDG", city: "Paris", country: "France", name: "Charles de Gaulle", lat: 49.0, lon: 2.55 },
  { code: "BCN", city: "Barcelona", country: "Spain", name: "El Prat", lat: 41.3, lon: 2.08 },
  { code: "CPH", city: "Copenhagen", country: "Denmark", name: "Kastrup", lat: 55.6, lon: 12.65 },
  { code: "KEF", city: "Reykjavik", country: "Iceland", name: "Keflavik", lat: 63.98, lon: -22.6 },
  { code: "RAK", city: "Marrakech", country: "Morocco", name: "Menara", lat: 31.6, lon: -8.0 },
  { code: "JFK", city: "New York", country: "United States", name: "John F. Kennedy", lat: 40.64, lon: -73.78 },
  { code: "YUL", city: "Montreal", country: "Canada", name: "Trudeau", lat: 45.47, lon: -73.74 },
  { code: "CPT", city: "Cape Town", country: "South Africa", name: "Cape Town Intl", lat: -33.97, lon: 18.6 },
  { code: "KIX", city: "Osaka / Kyoto", country: "Japan", name: "Kansai", lat: 34.43, lon: 135.23 },
];

export const HUB = "LIS";
export const airportBy = (code?: string | null) => AIRPORTS.find((a) => a.code === code);

export type Cabin = "economy" | "premium" | "business";
export const CABINS: Record<Cabin, { label: string; factor: number; blurb: string }> = {
  economy: { label: "Economy", factor: 1, blurb: "Considered seats with 31 inch pitch, warm meals and a blanket that is actually soft." },
  premium: { label: "Premium Economy", factor: 1.68, blurb: "Wider seats, quiet cabin of 24, priority boarding and a second checked bag." },
  business: { label: "Business", factor: 3.35, blurb: "Lie-flat suites with a door, a slow dinner service and lounge access before you fly." },
};

export type FareFamily = "light" | "classic" | "flex";
export const FARES: Record<FareFamily, { label: string; factor: number; perks: string[] }> = {
  light: { label: "Light", factor: 1, perks: ["Cabin bag 8 kg", "Seat assigned at check-in", "Changes not included"] },
  classic: { label: "Classic", factor: 1.22, perks: ["Cabin bag + 23 kg checked", "Choose your seat", "Change for a fee"] },
  flex: { label: "Flex", factor: 1.58, perks: ["2 x 23 kg checked bags", "Free changes", "Fully refundable"] },
};

export const TAX_PER_PAX_SEGMENT = 27.4;
export const CHILD_FACTOR = 0.8;

export type Flight = {
  id: string;
  from: string;
  to: string;
  date: string;
  departMin: number;
  durationMin: number;
  via?: string;
  layoverMin?: number;
  flightNos: string[];
  aircraft: string;
  seatsLeft: number;
  base: number;
};

export type Selection = { flight: Flight; fare: FareFamily };

export type SearchParams = {
  trip: "oneway" | "return";
  from: string;
  to: string;
  depart: string;
  ret: string;
  adults: number;
  children: number;
  cabin: Cabin;
};

function hash(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
export function rng(seed: string) {
  let a = hash(seed);
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const seedInt = (s: string, mod: number) => hash(s) % mod;

export function distanceKm(a: Airport, b: Airport) {
  const R = 6371;
  const r = (d: number) => (d * Math.PI) / 180;
  const dLat = r(b.lat - a.lat);
  const dLon = r(b.lon - a.lon);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
const legMinutes = (km: number) => Math.round((km / 790) * 60 + 32);

const SLOTS = [6 * 60 + 15, 7 * 60 + 40, 9 * 60 + 5, 10 * 60 + 50, 12 * 60 + 20, 14 * 60 + 35, 16 * 60 + 10, 18 * 60 + 45, 20 * 60 + 25, 22 * 60 + 55];

export function searchFlights(from: string, to: string, date: string): Flight[] {
  const a = airportBy(from);
  const b = airportBy(to);
  if (!a || !b || from === to) return [];
  const r = rng(`${from}-${to}-${date}`);
  if (r() < 0.1) return []; // some days a route simply doesn't operate
  const direct = from === HUB || to === HUB || distanceKm(a, b) < 2600;
  const hub = airportBy(HUB)!;
  const count = 3 + Math.floor(r() * 3);
  const slots = [...SLOTS].sort(() => r() - 0.5).slice(0, count).sort((x, y) => x - y);
  const km = direct ? distanceKm(a, b) : distanceKm(a, hub) + distanceKm(hub, b);
  return slots.map((slot, i) => {
    const jitter = Math.round((r() - 0.5) * 10) * 1;
    const departMin = slot + jitter;
    let durationMin: number;
    let layoverMin: number | undefined;
    const fn = () => `AV ${100 + Math.floor(r() * 880)}`;
    const flightNos = [fn()];
    if (direct) durationMin = legMinutes(km);
    else {
      layoverMin = 70 + Math.floor(r() * 9) * 15;
      durationMin = legMinutes(distanceKm(a, hub)) + layoverMin + legMinutes(distanceKm(hub, b));
      flightNos.push(fn());
    }
    const long = km > 4500;
    const peak = departMin > 7 * 60 && departMin < 10 * 60 ? 1.12 : departMin > 20 * 60 ? 0.9 : 1;
    const base = Math.round((42 + km * 0.061) * (0.86 + r() * 0.36) * peak * 100) / 100;
    return {
      id: `${from}${to}${date.replace(/-/g, "")}${i}`,
      from,
      to,
      date,
      departMin,
      durationMin,
      via: direct ? undefined : HUB,
      layoverMin,
      flightNos,
      aircraft: long ? (r() > 0.5 ? "Airbus A350-900" : "Boeing 787-9") : r() > 0.5 ? "Airbus A321neo" : "Airbus A220-300",
      seatsLeft: 2 + Math.floor(r() * 30),
      base,
    };
  });
}

export function cheapestFrom(from: string, to: string, startDate: string) {
  let best = Infinity;
  for (let i = 0; i < 14; i++) {
    for (const f of searchFlights(from, to, addDays(startDate, i))) best = Math.min(best, f.base);
  }
  return best === Infinity ? null : best + TAX_PER_PAX_SEGMENT;
}

export function farePrice(f: Flight, cabin: Cabin, fare: FareFamily, child = false) {
  const p = f.base * CABINS[cabin].factor * FARES[fare].factor * (child ? CHILD_FACTOR : 1);
  return Math.round(p * 100) / 100;
}

export function selectionTotal(sel: Selection, cabin: Cabin, adults: number, children: number) {
  const adult = farePrice(sel.flight, cabin, sel.fare);
  const child = farePrice(sel.flight, cabin, sel.fare, true);
  const taxes = TAX_PER_PAX_SEGMENT * (adults + children);
  return { adult, child, taxes, total: adult * adults + child * children + taxes };
}

/* dates */
const pad = (n: number) => String(n).padStart(2, "0");
export const toYmd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayYmd = () => toYmd(new Date());
export function parseYmd(s: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getMonth() === m - 1 && dt.getDate() === d ? dt : null;
}
export function addDays(s: string, n: number) {
  const d = parseYmd(s) ?? new Date();
  d.setDate(d.getDate() + n);
  return toYmd(d);
}
export function daysBetween(from: string, to: string) {
  const start = parseYmd(from);
  const end = parseYmd(to);
  if (!start || !end) return 0;
  return Math.round(
    (Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()) -
      Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) /
      86_400_000,
  );
}
export const MAX_DAYS_AHEAD = 330;

export const fmtTime = (min: number) => `${pad(Math.floor((min % 1440) / 60))}:${pad(min % 60)}`;
export const fmtDuration = (min: number) => `${Math.floor(min / 60)}h ${pad(min % 60)}m`;
export function fmtDate(s: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) {
  const d = parseYmd(s);
  return d ? d.toLocaleDateString("en-GB", opts) : s;
}
const money = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" });
export const fmtMoney = (n: number) => money.format(n);

/* search params */
export const defaultSearch = (): SearchParams => ({
  trip: "return",
  from: "LHR",
  to: "LIS",
  depart: addDays(todayYmd(), 14),
  ret: addDays(todayYmd(), 21),
  adults: 1,
  children: 0,
  cabin: "economy",
});

export function parseSearch(qs: string): SearchParams {
  const q = new URLSearchParams(qs);
  const d = defaultSearch();
  const cabin = q.get("cabin");
  return {
    trip: q.get("trip") === "oneway" ? "oneway" : "return",
    from: q.get("from") ?? d.from,
    to: q.get("to") ?? d.to,
    depart: q.get("depart") ?? d.depart,
    ret: q.get("ret") ?? (q.get("depart") ? addDays(q.get("depart")!, 7) : d.ret),
    adults: Number(q.get("adults") ?? 1),
    children: Number(q.get("children") ?? 0),
    cabin: cabin === "premium" || cabin === "business" ? cabin : "economy",
  };
}
export function serializeSearch(p: SearchParams) {
  const q = new URLSearchParams({ trip: p.trip, from: p.from, to: p.to, depart: p.depart, adults: String(p.adults), children: String(p.children), cabin: p.cabin });
  if (p.trip === "return") q.set("ret", p.ret);
  return q.toString();
}

export type SearchErrors = Partial<Record<"from" | "to" | "depart" | "ret" | "passengers", string>>;
export function validateSearch(p: SearchParams): SearchErrors {
  const e: SearchErrors = {};
  const today = todayYmd();
  const max = addDays(today, MAX_DAYS_AHEAD);
  if (!airportBy(p.from)) e.from = "Choose where you are flying from.";
  if (!airportBy(p.to)) e.to = "Choose where you are flying to.";
  else if (p.from === p.to) e.to = "Departure and arrival can't be the same airport.";
  if (!parseYmd(p.depart)) e.depart = "Enter a valid departure date.";
  else if (p.depart < today) e.depart = "Departure date is in the past. Pick today or later.";
  else if (p.depart > max) e.depart = `Schedules open ${MAX_DAYS_AHEAD} days ahead. Pick an earlier date.`;
  if (p.trip === "return") {
    if (!parseYmd(p.ret)) e.ret = "Enter a valid return date.";
    else if (parseYmd(p.depart) && p.ret < p.depart) e.ret = "Return must be on or after your departure date.";
    else if (p.ret > max) e.ret = `Schedules open ${MAX_DAYS_AHEAD} days ahead.`;
  }
  const { adults, children } = p;
  if (!Number.isInteger(adults) || adults < 1) e.passengers = "At least one adult must travel.";
  else if (!Number.isInteger(children) || children < 0 || adults + children > 9) e.passengers = "Up to 9 passengers per booking.";
  return e;
}

export type Destination = { code: string; img?: string; line: string; mood: string; season: string };
export const DESTINATIONS: Destination[] = [
  { code: "LIS", img: "lisbon.jpg", line: "Seven hills, one slow tram, and light that turns every street the colour of apricots.", mood: "Home port", season: "Best Apr to Oct" },
  { code: "KIX", img: "kyoto.jpg", line: "Lantern-lit lanes, cedar baths and breakfasts that take an hour on purpose.", mood: "Quiet wonder", season: "Best Mar to May, Nov" },
  { code: "KEF", img: "reykjavik.jpg", line: "Painted roofs under a sky that cannot decide between dawn and dusk.", mood: "Edge of the map", season: "Best Jun to Sep" },
  { code: "RAK", img: "marrakech.jpg", line: "Tiled courtyards, orange trees and the hush behind a riad door.", mood: "Warm escape", season: "Best Oct to Apr" },
  { code: "CPT", img: "capetown.jpg", line: "A mountain shaped like a table, two oceans and long golden evenings.", mood: "Big horizons", season: "Best Nov to Mar" },
];

export const img = (file: string) => `${import.meta.env.BASE_URL}img/${file}`;
