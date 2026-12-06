import { useState } from "react";
import { Link } from "wouter";
import { AIRPORTS, DESTINATIONS, addDays, defaultSearch, serializeSearch, todayYmd } from "@/lib/data";
import { usePageMeta } from "@/lib/meta";
import { DestinationCard } from "./home";
import { DestinationWeather } from "@/components/destination-weather";

export default function Destinations() {
  usePageMeta("Destinations", "Explore the fictional Avela Airways network: Lisbon, Kyoto, Reykjavik, Marrakech, Cape Town and more, with demo fares and real modelled weather.");
  const [wx, setWx] = useState("LIS");
  const [from, setFrom] = useState("LHR");
  const others = AIRPORTS.filter((a) => !DESTINATIONS.some((d) => d.code === a.code));
  const depart = addDays(todayYmd(), 21);
  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 pt-14">
      <p className="text-xs uppercase tracking-[0.3em] text-apricot">Destinations</p>
      <div className="flex flex-wrap items-end justify-between gap-6 mt-2">
        <h1 className="font-display text-5xl md:text-7xl leading-[0.95] max-w-3xl">Eleven cities, chosen slowly.</h1>
        <div>
          <label htmlFor="dest-from" className="block text-xs uppercase tracking-[0.16em] text-muted-foreground mb-1.5">Show fares from</label>
          <select id="dest-from" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-full border border-input bg-card px-4 py-2.5" data-testid="select-dest-from">
            {AIRPORTS.map((a) => <option key={a.code} value={a.code}>{a.city} ({a.code})</option>)}
          </select>
        </div>
      </div>
      <section className="mt-10" aria-label="Destination weather">
        <label htmlFor="wx-airport" className="block text-xs uppercase tracking-[0.16em] text-muted-foreground mb-1.5">Weather at</label>
        <select id="wx-airport" value={wx} onChange={(e) => setWx(e.target.value)} className="rounded-full border border-input bg-card px-4 py-2.5 mb-4" data-testid="select-weather-airport">
          {AIRPORTS.map((a) => <option key={a.code} value={a.code}>{a.city} ({a.code})</option>)}
        </select>
        <DestinationWeather airport={wx} />
      </section>
      <div className="mt-10 grid gap-5 md:grid-cols-2">
        {DESTINATIONS.map((d, i) => (
          <DestinationCard key={d.code} code={d.code} from={from} idx={i} tall={i === 0} eager />
        ))}
        <div className="rounded-[1.75rem] border border-border bg-card p-7">
          <h2 className="font-display text-3xl">Also on the map</h2>
          <p className="text-muted-foreground mt-2">Connecting through our Lisbon home port.</p>
          <ul className="mt-6 divide-y divide-border">
            {others.map((a) => {
              const origin = a.code === from ? "LIS" : from;
              return (
                <li key={a.code}>
                  <Link href={`/flights?${serializeSearch({ ...defaultSearch(), from: origin, to: a.code, depart, ret: addDays(depart, 7) })}`} className="flex items-center justify-between py-3.5 group" data-testid={`link-dest-${a.code}`}>
                    <span className="font-display text-2xl group-hover:text-apricot transition-colors">{a.city}</span>
                    <span className="text-sm text-muted-foreground">{a.country} <span className="font-mono ml-2">{a.code}</span></span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}
