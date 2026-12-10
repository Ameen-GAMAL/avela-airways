import { useMemo, useState } from "react";
import { Link } from "wouter";
import { AIRPORTS, addDays, defaultSearch, serializeSearch, todayYmd } from "@/lib/data";
import { usePageMeta } from "@/lib/meta";
import { DestinationCard } from "./home";
import { DestinationWeather } from "@/components/destination-weather";
import { useDestinations } from "@/lib/supabase-data";
import { supabaseConfigured } from "@/lib/supabase";

export default function Destinations() {
  usePageMeta("Destinations", "Explore the fictional Avela Airways network: Lisbon, Kyoto, Reykjavik, Marrakech, Cape Town and more, with demo fares and real modelled weather.");
  const { data: destinations = [], isPending: destinationsLoading, error: destinationsError } = useDestinations();
  const [wx, setWx] = useState("LIS");
  const [from, setFrom] = useState("LHR");
  const destinationCodes = useMemo(() => new Set(destinations.map((destination) => destination.code)), [destinations]);
  const others = AIRPORTS.filter((a) => !destinationCodes.has(a.code));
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
      {supabaseConfigured && destinationsLoading && <p className="mt-8 rounded-2xl border border-border bg-card p-5 text-muted-foreground" role="status">Loading destination notes…</p>}
      {(!supabaseConfigured || destinationsError) && <p className="mt-8 rounded-2xl border border-destructive/30 bg-destructive/5 p-5 text-sm" role="alert" data-testid="status-destinations-error">{supabaseConfigured ? "Destination content could not be loaded from Supabase. Run the Avela setup script in Supabase SQL Editor and check the Data API settings." : "Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in Replit Configurations."}</p>}
      {supabaseConfigured && !destinationsLoading && !destinationsError && destinations.length === 0 && <p className="mt-8 rounded-2xl border border-dashed border-input p-5 text-muted-foreground" role="status">No destination notes have been added yet.</p>}
      <div className="mt-10 grid gap-5 md:grid-cols-2">
        {supabaseConfigured && !destinationsLoading && !destinationsError && destinations.map((d, i) => (
          <DestinationCard key={d.code} destination={d} from={from} idx={i} tall={i === 0} eager />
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
