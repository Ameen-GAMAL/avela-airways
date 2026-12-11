import { useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AIRPORTS, addDays, defaultSearch, serializeSearch, todayYmd } from "@/lib/data";
import { usePageMeta } from "@/lib/meta";
import { DestinationCard } from "./home";
import { DestinationWeather } from "@/components/destination-weather";
import {
  accountDestinationFavoritesKey,
  deleteAccountDestinationFavorite,
  saveAccountDestinationFavorite,
  useAccountDestinationFavorites,
  useDestinations,
} from "@/lib/supabase-data";
import { supabaseConfigured } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/hooks/use-toast";

export default function Destinations() {
  const [location, setLocation] = useLocation();
  const savedView = location === "/saved-destinations";
  usePageMeta(savedView ? "Saved destinations" : "Destinations", savedView
    ? "Your private list of favorite Avela Airways destinations."
    : "Explore the fictional Avela Airways network: Lisbon, Kyoto, Reykjavik, Marrakech, Cape Town and more, with demo fares and real modelled weather.");
  const { data: destinations = [], isPending: destinationsLoading, error: destinationsError } = useDestinations();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const favoriteQuery = useAccountDestinationFavorites(user?.id ?? null);
  const favoriteCodes = useMemo(() => new Set(favoriteQuery.data ?? []), [favoriteQuery.data]);
  const [wx, setWx] = useState("LIS");
  const [from, setFrom] = useState("LHR");
  const destinationCodes = useMemo(() => new Set(destinations.map((destination) => destination.code)), [destinations]);
  const others = AIRPORTS.filter((a) => !destinationCodes.has(a.code));
  const visibleDestinations = savedView
    ? destinations.filter((destination) => favoriteCodes.has(destination.code))
    : destinations;
  const depart = addDays(todayYmd(), 21);
  const favoriteMutation = useMutation({
    mutationFn: async ({ code, save }: { code: string; save: boolean }) => {
      if (!user) throw new Error("Sign in to manage saved destinations.");
      if (save) await saveAccountDestinationFavorite(user.id, code);
      else await deleteAccountDestinationFavorite(user.id, code);
      return save;
    },
    onSuccess: async (saved) => {
      if (user) await queryClient.invalidateQueries({ queryKey: accountDestinationFavoritesKey(user.id) });
      toast({ title: saved ? "Destination saved" : "Destination removed" });
    },
    onError: (error) => {
      toast({
        title: "Couldn't update saved destinations",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    },
  });
  const toggleFavorite = (code: string, isFavorite: boolean) => {
    if (!user) {
      setLocation(`/auth?next=${encodeURIComponent(location)}`);
      return;
    }
    favoriteMutation.mutate({ code, save: !isFavorite });
  };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 pt-14">
      <p className="text-xs uppercase tracking-[0.3em] text-apricot">{savedView ? "Your collection" : "Destinations"}</p>
      <div className="flex flex-wrap items-end justify-between gap-6 mt-2">
        <h1 className="font-display text-5xl md:text-7xl leading-[0.95] max-w-3xl">{savedView ? "Places saved for later." : "Eleven cities, chosen slowly."}</h1>
        {!savedView && <div>
          <label htmlFor="dest-from" className="block text-xs uppercase tracking-[0.16em] text-muted-foreground mb-1.5">Show fares from</label>
          <select id="dest-from" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-full border border-input bg-card px-4 py-2.5" data-testid="select-dest-from">
            {AIRPORTS.map((a) => <option key={a.code} value={a.code}>{a.city} ({a.code})</option>)}
          </select>
        </div>}
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Link href="/destinations" aria-current={!savedView ? "page" : undefined} className={`rounded-full border px-4 py-2 text-sm transition-colors ${!savedView ? "border-teal-deep bg-teal-deep text-cream" : "border-input hover:bg-secondary"}`} data-testid="link-destinations-explore">Explore destinations</Link>
        <Link href="/saved-destinations" aria-current={savedView ? "page" : undefined} className={`rounded-full border px-4 py-2 text-sm transition-colors ${savedView ? "border-teal-deep bg-teal-deep text-cream" : "border-input hover:bg-secondary"}`} data-testid="link-saved-destinations">Saved destinations</Link>
      </div>
      {!savedView && <section className="mt-10" aria-label="Destination weather">
        <label htmlFor="wx-airport" className="block text-xs uppercase tracking-[0.16em] text-muted-foreground mb-1.5">Weather at</label>
        <select id="wx-airport" value={wx} onChange={(e) => setWx(e.target.value)} className="rounded-full border border-input bg-card px-4 py-2.5 mb-4" data-testid="select-weather-airport">
          {AIRPORTS.map((a) => <option key={a.code} value={a.code}>{a.city} ({a.code})</option>)}
        </select>
        <DestinationWeather airport={wx} />
      </section>}
      {supabaseConfigured && destinationsLoading && <p className="mt-8 rounded-2xl border border-border bg-card p-5 text-muted-foreground" role="status">Loading destination notes…</p>}
      {(!supabaseConfigured || destinationsError) && <p className="mt-8 rounded-2xl border border-destructive/30 bg-destructive/5 p-5 text-sm" role="alert" data-testid="status-destinations-error">{supabaseConfigured ? "Destination content could not be loaded from Supabase. Run the Avela setup script in Supabase SQL Editor and check the Data API settings." : "Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in Replit Configurations."}</p>}
      {savedView && !user && <div className="mt-8 rounded-2xl border border-border bg-card p-6" role="status" data-testid="status-saved-destinations-sign-in">
        <h2 className="font-display text-2xl">Sign in to see your saved places</h2>
        <p className="mt-2 text-sm text-muted-foreground">Your destination list is private to your account.</p>
        <Link href={`/auth?next=${encodeURIComponent("/saved-destinations")}`} className="mt-4 inline-flex min-h-11 items-center rounded-full bg-teal-deep px-5 py-2 text-sm text-cream hover:brightness-110">Sign in</Link>
      </div>}
      {user && favoriteQuery.isPending && <p className="mt-8 rounded-2xl border border-border bg-card p-5 text-muted-foreground" role="status">Loading your saved destinations…</p>}
      {user && favoriteQuery.error && <p className="mt-8 rounded-2xl border border-destructive/30 bg-destructive/5 p-5 text-sm" role="alert" data-testid="status-favorites-error">Your saved destinations could not be loaded. Check the Avela Supabase setup and try again.</p>}
      {savedView && user && !favoriteQuery.isPending && !favoriteQuery.error && visibleDestinations.length === 0 && <div className="mt-8 rounded-2xl border border-dashed border-input p-6" role="status" data-testid="status-no-saved-destinations">
        <h2 className="font-display text-2xl">No saved destinations yet</h2>
        <p className="mt-2 text-sm text-muted-foreground">Save a city from the destinations page and it will be waiting here.</p>
        <Link href="/destinations" className="mt-4 inline-flex min-h-11 items-center rounded-full border border-teal-deep px-5 py-2 text-sm text-teal-deep hover:bg-teal-deep hover:text-cream">Browse destinations</Link>
      </div>}
      {!savedView && !user && <p className="mt-6 text-sm text-muted-foreground">Sign in to save destinations to your private list.</p>}
      <div className="mt-10 grid gap-5 md:grid-cols-2">
        {supabaseConfigured && !destinationsLoading && !destinationsError && (!savedView || Boolean(user && !favoriteQuery.isPending && !favoriteQuery.error)) && visibleDestinations.map((d, i) => (
          <DestinationCard
            key={d.code}
            destination={d}
            from={from}
            idx={i}
            tall={!savedView && i === 0}
            eager
            isFavorite={favoriteCodes.has(d.code)}
            favoriteBusy={(favoriteMutation.isPending && favoriteMutation.variables?.code === d.code) || Boolean(user && (favoriteQuery.isPending || favoriteQuery.error))}
            onFavorite={() => toggleFavorite(d.code, favoriteCodes.has(d.code))}
          />
        ))}
        {!savedView && <div className="rounded-[1.75rem] border border-border bg-card p-7">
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
        </div>}
      </div>
    </div>
  );
}
