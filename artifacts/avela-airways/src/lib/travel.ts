import type { TravelProblem } from "@workspace/api-client-react";

export function problemOf(error: unknown): TravelProblem | null {
  if (!error || typeof error !== "object") return null;
  const data = (error as { data?: unknown }).data;
  if (data && typeof data === "object" && "code" in data) return data as TravelProblem;
  return null;
}

export function statusOf(error: unknown): number | null {
  const s = error && typeof error === "object" ? (error as { status?: unknown }).status : null;
  return typeof s === "number" ? s : null;
}

export function fmtStamp(iso: string, timeZone?: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone, timeZoneName: "short" }).format(d);
  } catch {
    return d.toLocaleString("en-GB");
  }
}

export function fmtCurrency(n: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: currency.toUpperCase(), maximumFractionDigits: 2 }).format(n);
  } catch {
    return `${n.toFixed(2)} ${currency.toUpperCase()}`;
  }
}

const WMO: Record<number, string> = {
  0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast", 45: "Fog", 48: "Rime fog",
  51: "Light drizzle", 53: "Drizzle", 55: "Dense drizzle", 56: "Freezing drizzle", 57: "Freezing drizzle",
  61: "Light rain", 63: "Rain", 65: "Heavy rain", 66: "Freezing rain", 67: "Freezing rain",
  71: "Light snow", 73: "Snow", 75: "Heavy snow", 77: "Snow grains", 80: "Rain showers", 81: "Rain showers",
  82: "Violent showers", 85: "Snow showers", 86: "Snow showers", 95: "Thunderstorm", 96: "Thunderstorm, hail", 99: "Thunderstorm, hail",
};
export const wmoLabel = (c: number | null) => (c == null ? "Conditions unavailable" : WMO[c] ?? `Code ${c}`);

export type Mode = "real" | "demo";
export const modeFrom = (qs: string): Mode => (new URLSearchParams(qs).get("mode") === "demo" ? "demo" : "real");
export const withMode = (serialized: string, mode: Mode) => (mode === "demo" ? `${serialized}&mode=demo` : serialized);
