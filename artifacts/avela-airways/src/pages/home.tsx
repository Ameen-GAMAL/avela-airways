import { Link } from "wouter";
import { ArrowUpRight, ShieldCheck, Undo2, Receipt, Smartphone, Heart } from "lucide-react";
import { SearchForm } from "@/components/search-form";
import { usePageMeta } from "@/lib/meta";
import { CABINS, addDays, airportBy, defaultSearch, img, serializeSearch, todayYmd, type Cabin } from "@/lib/data";
import { useDestinations, type DestinationRecord } from "@/lib/supabase-data";
import { supabaseConfigured } from "@/lib/supabase";

export function DestinationCard({ destination, from = "LHR", tall = false, idx = 0, eager = false, isFavorite = false, favoriteBusy = false, onFavorite }: { destination: DestinationRecord; from?: string; tall?: boolean; idx?: number; eager?: boolean; isFavorite?: boolean; favoriteBusy?: boolean; onFavorite?: () => void }) {
  const d = destination;
  const a = airportBy(d.code);
  const origin = from === d.code ? d.code === "LIS" ? "LHR" : "LIS" : from;
  const depart = addDays(todayYmd(), 21);
  const qs = serializeSearch({ ...defaultSearch(), from: origin, to: d.code, depart, ret: addDays(depart, 7) });
  return (
    <div
      className={`group relative overflow-hidden rounded-[1.75rem] bg-teal-deep ${tall ? "min-h-[460px] md:min-h-[560px]" : "min-h-[300px]"} rise`}
      style={{ animationDelay: `${idx * 80}ms` }}
      data-testid={`card-destination-${d.code}`}
    >
      <Link href={`/flights?${qs}`} className="absolute inset-0 block" aria-label={`Explore flights to ${a?.city ?? d.code}`}>
        {d.image && <img src={img(d.image)} alt="" loading={eager ? "eager" : "lazy"} onError={(event) => { event.currentTarget.style.display = "none"; }} className="absolute inset-0 h-full w-full object-cover transition-transform duration-[1.2s] ease-out group-hover:scale-[1.06]" />}
        <div className="absolute inset-0 bg-gradient-to-t from-teal-ink/90 via-teal-ink/25 to-transparent" />
        <div className="absolute top-4 left-4 rounded-full bg-cream/90 text-teal-ink text-xs px-3 py-1">{d.mood}</div>
        <div className="absolute inset-x-0 bottom-0 p-6 text-cream">
          <div className="flex items-end justify-between gap-4">
            <div>
              <div className="font-display text-4xl md:text-5xl leading-none">{a?.city ?? d.code}</div>
              <p className="mt-3 max-w-md text-cream/80 text-[0.95rem] leading-snug">{d.line}</p>
            </div>
            <span className="shrink-0 h-11 w-11 rounded-full bg-apricot text-teal-ink grid place-items-center transition-transform group-hover:rotate-45" aria-hidden="true">
              <ArrowUpRight className="h-5 w-5" />
            </span>
          </div>
          <div className="mt-4 flex gap-4 text-sm text-cream/70 border-t border-cream/15 pt-3">
            <span>From {airportBy(origin)?.city ?? origin}</span>
            <span className="text-cream underline underline-offset-4">Check real fares</span>
          </div>
        </div>
      </Link>
      {onFavorite && (
        <button
          type="button"
          onClick={onFavorite}
          disabled={favoriteBusy}
          aria-label={`${isFavorite ? "Remove" : "Save"} ${a?.city ?? d.code} ${isFavorite ? "from" : "to"} saved destinations`}
          aria-pressed={isFavorite}
          className="absolute right-4 top-4 z-10 grid h-11 w-11 place-items-center rounded-full bg-cream text-teal-deep shadow-md transition-colors hover:bg-apricot disabled:cursor-wait disabled:opacity-60"
          data-testid={`button-favorite-${d.code}`}
        >
          <Heart className={`h-5 w-5 ${isFavorite ? "fill-current" : ""}`} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export default function Home() {
  usePageMeta("Calm flights for curious travellers", "Search Avela Airways flights, book in a few calm steps and keep your digital boarding passes on your device.");
  const { data: destinations = [], isPending: destinationsLoading, error: destinationsError } = useDestinations();
  const steps = [
    { t: "Search with care", d: "Pick airports, dates and cabin. We'll stop you before a same-airport or past-date mistake." },
    { t: "Choose your fare", d: "Light, Classic or Flex, each with its baggage and change rules written plainly." },
    { t: "Review every euro", d: "Fares, taxes and travellers on one page before anything is confirmed." },
    { t: "Carry your ticket", d: "Boarding passes per traveller and flight, printable and saved on this device." },
  ];
  return (
    <>
      <section className="relative">
        <div className="relative h-[78vh] min-h-[560px] max-h-[820px] overflow-hidden">
          <img src={img("hero.jpg")} alt="View from an aircraft window over a sunlit coastline" className="absolute inset-0 h-full w-full object-cover scale-105" fetchPriority="high" />
          <div className="absolute inset-0 bg-gradient-to-b from-teal-ink/55 via-teal-ink/25 to-teal-ink/70" />
          <div className="relative mx-auto max-w-7xl px-4 sm:px-6 h-full flex flex-col justify-end pb-44 md:pb-40 text-cream">
            <p className="rise text-xs uppercase tracking-[0.3em] text-apricot mb-5">Avela Airways, since nowhere in particular</p>
            <h1 className="rise rise-2 font-display font-light text-[3.2rem] leading-[0.95] sm:text-7xl md:text-[6.5rem] max-w-5xl">
              Go somewhere that <em className="italic font-normal text-apricot">changes</em> you a little.
            </h1>
            <p className="rise rise-3 mt-6 max-w-xl text-lg text-cream/85">
              Eleven cities, one unhurried airline. Clear fares, kind people, and tickets that live right here on your device.
            </p>
          </div>
        </div>
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 -mt-32 md:-mt-28 z-10">
          <div className="rise rise-4 rounded-[1.75rem] bg-background/95 backdrop-blur border border-border p-5 sm:p-7 shadow-2xl shadow-teal-ink/20">
            <div className="flex items-baseline justify-between mb-1">
              <h2 className="font-display text-2xl">Where to next?</h2>
              <span className="hidden sm:inline text-xs text-muted-foreground">Taxes included</span>
            </div>
            <SearchForm initial={defaultSearch()} />
          </div>
        </div>
      </section>

      <section aria-label="Our promises" className="mx-auto max-w-7xl px-4 sm:px-6 mt-16 grid sm:grid-cols-2 lg:grid-cols-4 gap-x-10 gap-y-6">
        {[
          { i: Receipt, t: "The price you see", d: "Taxes included from the first screen. No surprises at the end." },
          { i: Undo2, t: "Change your mind", d: "Cancel from My trips, with a moment to undo if you slip." },
          { i: ShieldCheck, t: "Your details stay private", d: "Trip summaries can sync to your account; passenger and contact details stay in this browser." },
          { i: Smartphone, t: "Tickets that travel", d: "Boarding passes that open after a reload and print beautifully." },
        ].map(({ i: Icon, t, d }) => (
          <div key={t} className="flex gap-4">
            <Icon className="h-6 w-6 text-apricot shrink-0 mt-1" aria-hidden="true" />
            <div>
              <h3 className="font-medium">{t}</h3>
              <p className="text-sm text-muted-foreground mt-1 leading-relaxed">{d}</p>
            </div>
          </div>
        ))}
      </section>

      <section className="mx-auto max-w-7xl px-4 sm:px-6 mt-28" aria-labelledby="dest-h">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-apricot">Field notes</p>
            <h2 id="dest-h" className="font-display text-4xl md:text-6xl mt-2 max-w-2xl leading-[1]">Places we can't stop talking about</h2>
          </div>
          <Link href="/destinations" className="rounded-full border border-teal-deep px-5 py-2.5 hover:bg-teal-deep hover:text-cream transition-colors" data-testid="link-all-destinations">All destinations</Link>
        </div>
        {supabaseConfigured && destinationsLoading && <p className="rounded-2xl border border-border bg-card p-5 text-muted-foreground" role="status">Loading destination notes…</p>}
        {(!supabaseConfigured || destinationsError) && <p className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5 text-sm" role="alert" data-testid="status-destinations-error">{supabaseConfigured ? "Destinations could not be loaded from Supabase. Run the Avela setup script in Supabase SQL Editor and check the Data API settings." : "Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in Replit Configurations."}</p>}
        {supabaseConfigured && !destinationsLoading && !destinationsError && destinations.length === 0 && <p className="rounded-2xl border border-dashed border-input p-5 text-muted-foreground" role="status">No destination notes have been added yet.</p>}
        {supabaseConfigured && !destinationsLoading && !destinationsError && destinations.length > 0 && (
          <div className="grid gap-5 md:grid-cols-12">
            {destinations.slice(0, 5).map((destination, idx) => {
              const spanClass = idx === 0 ? "md:col-span-7 md:row-span-2" : idx === 1 || idx === 2 ? "md:col-span-5" : idx === 3 ? "md:col-span-5" : "md:col-span-7";
              return <div key={destination.code} className={spanClass}><DestinationCard destination={destination} tall={idx === 0} idx={idx} /></div>;
            })}
          </div>
        )}
      </section>

      <section className="mt-28 bg-teal-deep text-cream" aria-labelledby="how-h">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-20 grid lg:grid-cols-[0.9fr_1.1fr] gap-14">
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-apricot">How it works</p>
            <h2 id="how-h" className="font-display text-4xl md:text-5xl mt-3 leading-[1.05]">Four quiet steps from daydream to boarding pass.</h2>
            <p className="mt-5 text-cream/70 max-w-md">Every step can be undone. You'll always see where you are, what it costs, and what comes next.</p>
          </div>
          <ol className="space-y-0">
            {steps.map((s, i) => (
              <li key={s.t} className="grid grid-cols-[3.5rem_1fr] gap-4 py-6 border-t border-cream/15 first:border-t-0">
                <span className="font-display text-4xl text-apricot leading-none">0{i + 1}</span>
                <div>
                  <h3 className="text-xl font-medium">{s.t}</h3>
                  <p className="text-cream/70 mt-1.5">{s.d}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 sm:px-6 mt-28 grid lg:grid-cols-2 gap-12 items-center" aria-labelledby="cabin-h">
        <div className="relative">
          <img src={img("cabin.jpg")} alt="A calm Avela cabin with cream seats and window light" loading="lazy" className="rounded-[2rem] w-full aspect-[4/5] object-cover" />
          <div className="absolute -bottom-6 -right-2 sm:right-6 bg-apricot text-teal-ink rounded-2xl px-5 py-4 max-w-[15rem] rotate-[-2deg]">
            <div className="font-display text-3xl">31 in</div>
            <div className="text-sm">minimum seat pitch, even in Economy</div>
          </div>
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.3em] text-apricot">On board</p>
          <h2 id="cabin-h" className="font-display text-4xl md:text-5xl mt-3 leading-[1.05]">Three cabins, one temperament.</h2>
          <dl className="mt-8 divide-y divide-border border-y border-border">
            {(Object.keys(CABINS) as Cabin[]).map((c) => (
              <div key={c} className="py-5 grid sm:grid-cols-[11rem_1fr] gap-2">
                <dt className="font-display text-2xl">{CABINS[c].label}</dt>
                <dd className="text-muted-foreground leading-relaxed">{CABINS[c].blurb}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 sm:px-6 mt-32 text-center" aria-label="Traveller note">
        <blockquote className="font-display text-3xl md:text-[2.7rem] leading-[1.15] font-light">
          "Watch Iceland arrive like a rumour."
        </blockquote>
      </section>

      <section className="mx-auto max-w-7xl px-4 sm:px-6 mt-28">
        <div className="rounded-[2rem] bg-sand/70 border border-border p-8 md:p-12 grid md:grid-cols-[1.4fr_1fr] gap-8 items-center">
          <div>
            <h2 className="font-display text-3xl md:text-4xl">Already booked something?</h2>
            <p className="mt-3 text-muted-foreground max-w-lg">Sign in to keep trip summaries with your account. Passenger and contact details remain in the browser where you booked.</p>
          </div>
          <div className="flex flex-wrap gap-3 md:justify-end">
            <Link href="/trips" className="rounded-full bg-teal-deep text-cream px-6 py-3 font-medium hover:brightness-110" data-testid="link-cta-trips">Open My trips</Link>
            <Link href="/help" className="rounded-full border border-teal-deep px-6 py-3 font-medium hover:bg-card" data-testid="link-cta-help">Baggage and help</Link>
          </div>
        </div>
      </section>
    </>
  );
}
