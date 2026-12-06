import { useState } from "react";
import { CloudSun, Droplets, AlertTriangle } from "lucide-react";
import { useGetDestinationWeather, getGetDestinationWeatherQueryKey, type GetDestinationWeatherUnits } from "@workspace/api-client-react";
import { airportBy, fmtDate } from "@/lib/data";
import { fmtStamp, problemOf, wmoLabel } from "@/lib/travel";
import { RetryButton } from "./retry-button";

export function DestinationWeather({ airport, travelDates = [] }: { airport: string; travelDates?: { label: string; date: string }[] }) {
  const [units, setUnits] = useState<GetDestinationWeatherUnits>("celsius");
  const params = { airport, units };
  const q = useGetDestinationWeather(params, { query: { enabled: /^[A-Z]{3}$/.test(airport), retry: false, staleTime: 10 * 60_000, queryKey: getGetDestinationWeatherQueryKey(params) } });
  const w = q.data;
  const city = airportBy(airport)?.city ?? airport;
  const problem = problemOf(q.error);
  const unit = w?.temperatureUnit ?? (units === "celsius" ? "°C" : "°F");
  const r = (n: number | null) => (n == null ? "–" : `${Math.round(n)}${unit}`);

  return (
    <section className="rounded-[1.5rem] border border-border bg-card p-5 sm:p-6" aria-labelledby={`wx-${airport}`} data-testid={`section-weather-${airport}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[0.7rem] uppercase tracking-[0.2em] text-apricot">Modelled weather, real data</p>
          <h2 id={`wx-${airport}`} className="font-display text-2xl mt-1">{city} this week</h2>
        </div>
        <div role="radiogroup" aria-label="Temperature units" className="flex rounded-full border border-input p-0.5 text-sm">
          {(["celsius", "fahrenheit"] as const).map((u) => (
            <button key={u} role="radio" aria-checked={units === u} onClick={() => setUnits(u)} className={`min-h-11 min-w-11 px-3 py-1 rounded-full ${units === u ? "bg-teal-deep text-cream" : "hover:bg-secondary"}`} data-testid={`button-units-${u}`}>
              {u === "celsius" ? "°C" : "°F"}
            </button>
          ))}
        </div>
      </div>

      <div aria-live="polite" aria-busy={q.isLoading}>
        {q.isLoading ? (
          <div className="mt-5 grid grid-cols-7 gap-2">{Array.from({ length: 7 }, (_, i) => <div key={i} className="h-24 rounded-xl bg-muted animate-pulse" />)}</div>
        ) : q.isError ? (
          <div className="mt-5 rounded-xl bg-destructive/5 border border-destructive/30 p-4 text-sm" role="alert">
            <p className="flex gap-2 font-medium"><AlertTriangle className="h-4 w-4 text-destructive mt-0.5 shrink-0" />Weather for {city} is unavailable right now.</p>
            <p className="text-muted-foreground mt-1">{problem?.code === "rate_limit" ? "The weather service asked us to slow down." : problem?.error ?? "The forecast service did not respond."} No forecast is shown rather than a guess.</p>
            <RetryButton retryAfter={problem?.retryAfter ?? 0} onRetry={() => q.refetch()} testId="button-retry-weather" />
          </div>
        ) : w ? (
          <>
            <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-2">
              <div className="font-display text-5xl" data-testid="text-weather-current">{r(w.temperature)}</div>
              <div className="pb-1">
                <div className="flex items-center gap-1.5 font-medium"><CloudSun className="h-4 w-4 text-apricot" aria-hidden="true" />{wmoLabel(w.weatherCode)}</div>
                <div className="text-xs text-muted-foreground">Model time {fmtStamp(w.currentTime, w.timezone)} · {w.timezone}</div>
              </div>
            </div>
            <ol className="mt-5 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2" aria-label="Seven-day local forecast">
              {w.days.map((d) => {
                const tag = travelDates.find((t) => t.date === d.date);
                return (
                  <li key={d.date} className={`rounded-xl border p-3 text-sm ${tag ? "border-apricot bg-apricot/10" : "border-border bg-background/60"}`} data-testid={`weather-day-${d.date}`}>
                    <div className="text-xs text-muted-foreground">{fmtDate(d.date, { weekday: "short", day: "numeric", month: "short" })}</div>
                    {tag && <div className="text-[0.65rem] uppercase tracking-wider text-apricot">{tag.label}</div>}
                    <div className="font-medium mt-1">{r(d.high)} <span className="text-muted-foreground font-normal">/ {r(d.low)}</span></div>
                    <div className="text-xs mt-1 leading-snug">{wmoLabel(d.weatherCode)}</div>
                    <div className="text-xs mt-1 flex items-center gap-1 text-teal-deep"><Droplets className="h-3 w-3" aria-hidden="true" />{d.rainProbability == null ? "–" : `${Math.round(d.rainProbability)}%`}<span className="sr-only"> chance of rain</span></div>
                  </li>
                );
              })}
            </ol>
            {travelDates.filter((t) => !w.days.some((d) => d.date === t.date)).map((t) => (
              <p key={t.label} className="mt-3 text-sm text-muted-foreground" data-testid={`text-weather-horizon-${t.label.toLowerCase()}`}>
                {t.label} on {fmtDate(t.date)} is outside the seven-day forecast window, so no forecast is shown for it.
              </p>
            ))}
            <p className="mt-4 text-xs text-muted-foreground">
              Retrieved {fmtStamp(w.retrievedAt)}. Weather data by <a className="underline" href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>, licensed <a className="underline" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>. Used on the free non-commercial tier for this demo. Model output, not an observation.
            </p>
          </>
        ) : null}
      </div>
    </section>
  );
}
