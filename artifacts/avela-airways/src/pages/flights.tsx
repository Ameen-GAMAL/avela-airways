import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { Check, ChevronDown, Luggage, Pencil, PlaneTakeoff, PlaneLanding, AlertTriangle, CalendarX } from "lucide-react";
import { SearchForm } from "@/components/search-form";
import { FlightLine } from "@/components/flight-line";
import { RealFares } from "@/components/real-fares";
import { DestinationWeather } from "@/components/destination-weather";
import { modeFrom, withMode } from "@/lib/travel";
import { usePageMeta } from "@/lib/meta";
import { saveDraft } from "@/lib/storage";
import {
  CABINS,
  FARES,
  MAX_DAYS_AHEAD,
  addDays,
  airportBy,
  daysBetween,
  farePrice,
  fmtDate,
  fmtMoney,
  parseSearch,
  searchFlights,
  selectionTotal,
  serializeSearch,
  todayYmd,
  validateSearch,
  type FareFamily,
  type Flight,
  type Selection,
} from "@/lib/data";

type Sort = "price" | "depart" | "duration";

export default function Flights() {
  const qs = useSearch();
  const [, setLocation] = useLocation();
  const p = useMemo(() => parseSearch(qs), [qs]);
  const mode = modeFrom(qs);
  const errors = validateSearch(p);
  const valid = Object.keys(errors).length === 0;
  const [editing, setEditing] = useState(false);
  const [out, setOut] = useState<Selection | null>(null);
  const [ret, setRet] = useState<Selection | null>(null);
  const [sort, setSort] = useState<Sort>("price");
  const [nonstop, setNonstop] = useState(false);
  const [announce, setAnnounce] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);

  usePageMeta(
    `Flights ${airportBy(p.from)?.city ?? ""} to ${airportBy(p.to)?.city ?? ""}`,
    "Compare real cached fares from an external provider, or try the fictional Avela Airways booking demo.",
  );

  // Clear only the affected selections when the route or dates change.
  const key = [p.from, p.to, p.adults, p.children, p.cabin, p.trip, mode].join("|");
  const lastSearch = useRef({ key, depart: p.depart, ret: p.ret });
  useEffect(() => {
    const previous = lastSearch.current;
    if (previous.key !== key || previous.depart !== p.depart) {
      setOut(null);
      setRet(null);
    } else if (previous.ret !== p.ret) {
      setRet(null);
    }
    lastSearch.current = { key, depart: p.depart, ret: p.ret };
  }, [key, p.depart, p.ret]);

  const leg: "out" | "ret" | "done" = !out ? "out" : p.trip === "return" && !ret ? "ret" : "done";
  const legDate = leg === "ret" ? p.ret : p.depart;
  const legFrom = leg === "ret" ? p.to : p.from;
  const legTo = leg === "ret" ? p.from : p.to;

  const flights = useMemo(() => {
    if (!valid || leg === "done") return [];
    let list = searchFlights(legFrom, legTo, legDate);
    if (nonstop) list = list.filter((f) => !f.via);
    return [...list].sort((a, b) => (sort === "price" ? a.base - b.base : sort === "depart" ? a.departMin - b.departMin : a.durationMin - b.durationMin));
  }, [valid, leg, legFrom, legTo, legDate, nonstop, sort]);
  const hiddenByFilter = useMemo(() => (valid && leg !== "done" && nonstop ? searchFlights(legFrom, legTo, legDate).length - flights.length : 0), [valid, leg, nonstop, legFrom, legTo, legDate, flights.length]);
  const cheapest = flights.length ? Math.min(...flights.map((f) => f.base)) : 0;

  const tooSoon = (f: Flight) => {
    if (leg !== "ret" || !out || p.ret !== p.depart) return false;
    return f.departMin < out.flight.departMin + out.flight.durationMin + 120;
  };

  const choose = (flight: Flight, fare: FareFamily) => {
    const sel = { flight, fare };
    if (leg === "out") {
      setOut(sel);
      setAnnounce(`Outbound flight ${flight.flightNos.join(" and ")} selected with ${FARES[fare].label} fare.${p.trip === "return" ? " Now choose your return flight." : ""}`);
    } else {
      setRet(sel);
      setAnnounce(`Return flight selected with ${FARES[fare].label} fare. Review your total below.`);
    }
    requestAnimationFrame(() => headingRef.current?.focus());
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const changeDate = (d: string) => {
    const next = { ...p };
    if (leg === "ret") next.ret = d;
    else {
      const shift = daysBetween(p.depart, d);
      next.depart = d;
      if (next.trip === "return") {
        const shiftedReturn = addDays(p.ret, shift);
        next.ret = shiftedReturn > max ? max : shiftedReturn;
      }
      setRet(null);
    }
    setLocation(`/flights?${withMode(serializeSearch(next), mode)}`, { replace: true });
  };

  const totals = [out, ret].filter(Boolean).map((s) => selectionTotal(s!, p.cabin, p.adults, p.children));
  const grand = totals.reduce((a, t) => a + t.total, 0);
  const pax = p.adults + p.children;

  const proceed = () => {
    const segments = [out, ret].filter(Boolean) as Selection[];
    if (!saveDraft({ search: p, segments })) {
      setAnnounce("We couldn't hold your selection in this browser. Please enable storage and try again.");
      return;
    }
    setLocation("/booking");
  };

  const today = todayYmd();
  const max = addDays(today, MAX_DAYS_AHEAD);
  const strip = Array.from({ length: 7 }, (_, i) => addDays(legDate, i - 3));
  const nextAvailable = useMemo(() => {
    if (!valid || leg === "done" || flights.length > 0 || hiddenByFilter > 0) return null;
    for (let offset = 1; offset <= 30; offset++) {
      const date = addDays(legDate, offset);
      if (date > max) break;
      if (leg === "out" && p.trip === "return" && addDays(p.ret, daysBetween(p.depart, date)) > max) break;
      const options = nonstop ? searchFlights(legFrom, legTo, date).filter((flight) => !flight.via) : searchFlights(legFrom, legTo, date);
      if (options.length) return { date, count: options.length };
    }
    return null;
  }, [valid, leg, flights.length, hiddenByFilter, legDate, legFrom, legTo, p.trip, p.depart, p.ret, nonstop, max]);

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 pt-10 pb-40">
      <div className="sr-only" aria-live="polite">{announce}</div>
      {/* summary bar */}
      <div className="rounded-[1.5rem] bg-teal-deep text-cream p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="font-display text-3xl sm:text-4xl">
              {airportBy(p.from)?.city ?? p.from} <span className="text-apricot">{p.trip === "return" ? "⇄" : "→"}</span> {airportBy(p.to)?.city ?? p.to}
            </div>
            <div className="text-cream/70 text-sm mt-1">
              {fmtDate(p.depart)}
              {p.trip === "return" && ` to ${fmtDate(p.ret)}`} · {pax} traveller{pax > 1 ? "s" : ""} · {CABINS[p.cabin].label}
            </div>
          </div>
          <button onClick={() => setEditing((e) => !e)} aria-expanded={editing} className="min-h-11 rounded-full border border-cream/30 px-4 py-2 text-sm flex items-center gap-2 hover:bg-cream/10" data-testid="button-edit-search">
            <Pencil className="h-4 w-4" /> {editing ? "Close" : "Edit search"}
          </button>
        </div>
        {(editing || !valid) && (
          <div className="mt-5 rounded-2xl bg-background text-foreground p-4 sm:p-5">
            <SearchForm key={qs} initial={p} compact mode={mode} onSubmitted={() => setEditing(false)} />
          </div>
        )}
      </div>

      <div className="mt-6 rounded-2xl border border-border bg-card/70 p-3 sm:flex sm:items-center sm:justify-between sm:gap-5 sm:p-4">
        <div role="tablist" aria-label="Results mode" className="grid grid-cols-2 rounded-full border border-input bg-background p-1 text-sm sm:inline-flex sm:shrink-0">
          {(["real", "demo"] as const).map((m) => (
            <button key={m} role="tab" aria-selected={mode === m} onClick={() => setLocation(`/flights?${withMode(serializeSearch(p), m)}`)} className={`min-h-11 px-4 py-2 rounded-full transition-colors ${mode === m ? "bg-teal-deep text-cream" : "hover:bg-secondary"}`} data-testid={`tab-mode-${m}`}>
              {m === "real" ? "Provider fares" : "Avela demo"}
            </button>
          ))}
        </div>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:mt-0" data-testid="text-mode-explanation">
          {mode === "real"
            ? "Cached third-party quotes for real airlines. Use the provider link to continue there, or save a separate local-only Avela reservation."
            : "Fictional schedules and prices. Continue to create a pretend Avela ticket saved only in this browser; no payment is taken."}
        </p>
      </div>

      {!valid ? (
        <div className="mt-10 rounded-2xl border border-destructive/40 bg-destructive/5 p-6 flex gap-3" role="alert">
          <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
          <div>
            <h1 className="font-medium">This search needs a small fix</h1>
            <ul className="mt-2 text-sm list-disc pl-5 space-y-1">{Object.values(errors).map((e) => <li key={e}>{e}</li>)}</ul>
          </div>
        </div>
      ) : mode === "real" ? (
        <>
          <RealFares p={p} onEditSearch={() => { setEditing(true); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
          <div className="mt-10"><DestinationWeather airport={p.to} travelDates={[{ label: "Departure", date: p.depart }, ...(p.trip === "return" ? [{ label: "Return", date: p.ret }] : [])]} /></div>
        </>
      ) : (
        <>
          <div className="mt-6 rounded-2xl bg-apricot/15 border border-apricot/50 px-4 py-3 text-sm" role="note" data-testid="text-demo-label"><strong>Fictional Avela demo.</strong> These schedules and prices are generated for this demo. Continuing saves a pretend ticket in this browser only; it is not an airline booking and no payment is taken.</div>
          {/* progress */}
          <ol className="mt-8 flex flex-wrap gap-2 text-sm" aria-label="Booking progress">
            {[
              { k: "out", l: "Outbound" },
              ...(p.trip === "return" ? [{ k: "ret", l: "Return" }] : []),
              { k: "pax", l: "Travellers" },
              { k: "review", l: "Review" },
            ].map((s, i) => {
              const done = (s.k === "out" && out) || (s.k === "ret" && ret);
              const cur = s.k === leg || (leg === "done" && s.k === "pax");
              return (
                <li key={s.k} aria-current={cur ? "step" : undefined} className={`flex items-center gap-2 px-3 py-1.5 rounded-full border ${cur ? "border-teal-deep bg-card font-medium" : done ? "border-transparent text-teal-deep" : "border-transparent text-muted-foreground"}`}>
                  <span className={`h-5 w-5 rounded-full grid place-items-center text-[0.7rem] ${done ? "bg-teal-deep text-cream" : cur ? "bg-apricot text-teal-ink" : "bg-muted"}`}>{done ? <Check className="h-3 w-3" /> : i + 1}</span>
                  {s.l}
                </li>
              );
            })}
          </ol>

          {/* chosen */}
          {[out, ret].map((s, i) =>
            s ? (
              <div key={i} className="mt-4 rounded-2xl border border-teal-deep/30 bg-card p-5 rise" style={{ animationDuration: ".4s" }}>
                <div className="flex items-center justify-between gap-3 mb-4 text-sm">
                  <span className="flex items-center gap-2 font-medium text-teal-deep">
                    {i === 0 ? <PlaneTakeoff className="h-4 w-4" /> : <PlaneLanding className="h-4 w-4" />}
                    {i === 0 ? "Outbound" : "Return"} · {fmtDate(s.flight.date)} · {FARES[s.fare].label}
                  </span>
                  <button
                    className="underline underline-offset-4 hover:text-apricot"
                    onClick={() => {
                      if (i === 0) {
                        setOut(null);
                        setRet(null);
                        setAnnounce("Outbound selection cleared. Choose an outbound flight.");
                      } else {
                        setRet(null);
                        setAnnounce("Return selection cleared.");
                      }
                    }}
                    data-testid={`button-change-${i === 0 ? "outbound" : "return"}`}
                  >
                    Change
                  </button>
                </div>
                <FlightLine f={s.flight} size="sm" />
              </div>
            ) : null,
          )}

          {leg !== "done" && (
            <section className="mt-10" aria-labelledby="leg-h">
              <h1 id="leg-h" ref={headingRef} tabIndex={-1} className="font-display text-3xl sm:text-4xl outline-none">
                {leg === "out" ? "Choose your outbound flight" : "Now, the way home"}
              </h1>
              <p className="text-muted-foreground mt-1">
                {airportBy(legFrom)?.city} to {airportBy(legTo)?.city}. Prices are per adult, taxes included, demo fares only.
              </p>

              <div className="mt-5 -mx-4 px-4 overflow-x-auto">
                <div className="flex gap-2 min-w-max" role="group" aria-label="Choose a different date">
                  {strip.map((d) => {
                    const shiftedReturn = leg === "out" && p.trip === "return" ? addDays(p.ret, daysBetween(p.depart, d)) : p.ret;
                    const disabled = d < today || d > max || (leg === "ret" && d < p.depart) || (leg === "out" && p.trip === "return" && shiftedReturn > max);
                    const list = disabled ? [] : searchFlights(legFrom, legTo, d);
                    const min = list.length ? Math.min(...list.map((f) => f.base)) : null;
                    const sel = d === legDate;
                    return (
                      <button
                        key={d}
                        disabled={disabled}
                        onClick={() => changeDate(d)}
                        aria-pressed={sel}
                        aria-label={`${fmtDate(d, { weekday: "long", day: "numeric", month: "long" })}${min ? `, from ${fmtMoney(farePrice({ ...list[0], base: min }, p.cabin, "light"))}` : disabled ? ", unavailable" : ", no flights"}`}
                        className={`w-[6.5rem] rounded-2xl border px-3 py-2.5 text-left transition-all disabled:opacity-35 disabled:cursor-not-allowed ${sel ? "bg-teal-deep text-cream border-teal-deep" : "bg-card border-border hover:border-teal-deep"}`}
                        data-testid={`button-date-${d}`}
                      >
                        <div className="text-xs opacity-75">{fmtDate(d, { weekday: "short" })}</div>
                        <div className="font-medium">{fmtDate(d, { day: "numeric", month: "short" })}</div>
                        <div className={`text-xs mt-0.5 ${sel ? "text-apricot" : "text-muted-foreground"}`}>{min ? fmtMoney(farePrice({ ...list[0], base: min }, p.cabin, "light")) : "No flights"}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-3 text-sm">
                <label className="flex min-h-11 items-center gap-2 cursor-pointer rounded-full border border-input px-3.5 py-2 bg-card has-[:checked]:border-teal-deep has-[:checked]:bg-secondary">
                  <input type="checkbox" checked={nonstop} onChange={(e) => setNonstop(e.target.checked)} className="accent-[hsl(186_64%_21%)] h-4 w-4" data-testid="checkbox-nonstop" />
                  Nonstop only
                </label>
                <div className="flex items-center gap-2 ml-auto">
                  <label htmlFor="sort">Sort by</label>
                  <div className="relative">
                    <select id="sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="min-h-11 appearance-none rounded-full border border-input bg-card pl-3.5 pr-8 py-2 cursor-pointer" data-testid="select-sort">
                      <option value="price">Lowest price</option>
                      <option value="depart">Earliest departure</option>
                      <option value="duration">Shortest journey</option>
                    </select>
                    <ChevronDown className="h-4 w-4 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>
              </div>
              <p className="mt-3 text-sm text-muted-foreground" aria-live="polite">
                {flights.length} flight{flights.length === 1 ? "" : "s"} on {fmtDate(legDate, { weekday: "long", day: "numeric", month: "long" })}
              </p>

              {flights.length === 0 ? (
                <div className="mt-6 rounded-[1.75rem] border border-dashed border-input bg-card/60 p-10 text-center">
                  <CalendarX className="h-10 w-10 mx-auto text-apricot" aria-hidden="true" />
                  <h2 className="font-display text-2xl mt-4">{hiddenByFilter > 0 ? "Only connecting flights this day" : "We don't fly this route on this day"}</h2>
                  <p className="text-muted-foreground mt-2 max-w-md mx-auto">
                    {hiddenByFilter > 0 ? `${hiddenByFilter} flight${hiddenByFilter > 1 ? "s" : ""} with one stop in Lisbon are hidden by your filter.` : "Small airline, careful schedule. Try a nearby date from the strip above."}
                  </p>
                  {hiddenByFilter > 0 ? (
                    <button onClick={() => setNonstop(false)} className="mt-5 rounded-full bg-teal-deep text-cream px-5 py-2.5" data-testid="button-show-all">Show connecting flights</button>
                  ) : nextAvailable ? (
                    <button onClick={() => changeDate(nextAvailable.date)} className="mt-5 rounded-full bg-teal-deep text-cream px-5 py-2.5" data-testid="button-next-available">
                      Go to {fmtDate(nextAvailable.date)} · {nextAvailable.count} flight{nextAvailable.count === 1 ? "" : "s"}
                    </button>
                  ) : (
                    <button onClick={() => { setEditing(true); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="mt-5 rounded-full bg-teal-deep text-cream px-5 py-2.5" data-testid="button-change-search">
                      Change route or dates
                    </button>
                  )}
                </div>
              ) : (
                <ul className="mt-5 space-y-4">
                  {flights.map((f, idx) => (
                    <FlightCard key={f.id} f={f} idx={idx} cabin={p.cabin} cheapest={f.base === cheapest} blocked={tooSoon(f)} onChoose={choose} selected={(leg === "out" ? out : ret)?.flight.id === f.id ? (leg === "out" ? out : ret)!.fare : undefined} />
                  ))}
                </ul>
              )}
            </section>
          )}

          {leg === "done" && (
            <div className="mt-10 rounded-[1.75rem] bg-sand/60 border border-border p-8 text-center rise">
              <h1 ref={headingRef} tabIndex={-1} className="font-display text-3xl outline-none">Lovely. Your flights are chosen.</h1>
              <p className="text-muted-foreground mt-2">Next, tell us who is travelling. You can still change any flight above.</p>
            </div>
          )}
          <div className="mt-12"><DestinationWeather airport={p.to} travelDates={[{ label: "Departure", date: p.depart }, ...(p.trip === "return" ? [{ label: "Return", date: p.ret }] : [])]} /></div>
        </>
      )}

      {out && valid && mode === "demo" && (
        <div className="no-print fixed bottom-0 inset-x-0 z-30 bg-background/95 backdrop-blur border-t border-border" data-ask-avela-obstacle="booking-summary">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
            <div>
              <div className="text-xs text-muted-foreground">{leg === "done" ? "Total for" : "So far, for"} {pax} traveller{pax > 1 ? "s" : ""}, demo fare</div>
              <div className="font-display text-2xl sm:text-3xl" data-testid="text-running-total">{fmtMoney(grand)}</div>
            </div>
            <button
              onClick={proceed}
              disabled={leg !== "done"}
              className="rounded-full bg-apricot text-teal-ink font-semibold px-6 py-3 disabled:bg-muted disabled:text-muted-foreground disabled:cursor-not-allowed hover:brightness-105 active:scale-[0.98] transition-all"
              data-testid="button-continue"
            >
              {leg === "done" ? "Continue to travellers" : "Choose return flight"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function FlightCard({ f, idx, cabin, cheapest, blocked, onChoose, selected }: { f: Flight; idx: number; cabin: keyof typeof CABINS; cheapest: boolean; blocked: boolean; onChoose: (f: Flight, fare: FareFamily) => void; selected?: FareFamily }) {
  const [open, setOpen] = useState(false);
  return (
    <li className={`rounded-[1.5rem] border bg-card overflow-hidden rise transition-shadow hover:shadow-lg hover:shadow-teal-deep/5 ${blocked ? "opacity-60" : ""}`} style={{ animationDelay: `${idx * 50}ms`, animationDuration: ".45s" }} data-testid={`card-flight-${f.id}`}>
      <div className="p-5 sm:p-6 grid md:grid-cols-[1fr_auto] gap-5 items-center">
        <div>
          <div className="flex flex-wrap gap-2 mb-4 text-xs">
            <span className="font-mono text-muted-foreground">{f.flightNos.join(" + ")}</span>
            <span className="text-muted-foreground">· {f.aircraft}</span>
            {cheapest && <span className="rounded-full bg-apricot/20 text-teal-ink px-2 py-0.5">Lowest fare today</span>}
            {f.seatsLeft < 7 && <span className="rounded-full bg-destructive/10 text-destructive px-2 py-0.5">{f.seatsLeft} seats left at this price</span>}
          </div>
          <FlightLine f={f} />
        </div>
        <div className="md:border-l md:pl-6 border-border flex md:flex-col items-center md:items-end justify-between gap-2">
          <div className="md:text-right">
            <div className="text-xs text-muted-foreground">from</div>
            <div className="font-display text-3xl">{fmtMoney(farePrice(f, cabin, "light"))}</div>
          </div>
          <button
            onClick={() => setOpen((o) => !o)}
            disabled={blocked}
            aria-expanded={open}
            aria-controls={`fares-${f.id}`}
            className="min-h-11 rounded-full border border-teal-deep px-4 py-2 text-sm font-medium flex items-center gap-1.5 hover:bg-teal-deep hover:text-cream transition-colors disabled:opacity-50 disabled:pointer-events-none"
            data-testid={`button-fares-${f.id}`}
          >
            {blocked ? "Too soon after arrival" : open ? "Hide fares" : "See fares"}
            {!blocked && <ChevronDown className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} />}
          </button>
        </div>
      </div>
      {open && !blocked && (
        <div id={`fares-${f.id}`} className="border-t border-border bg-background/60 p-4 sm:p-5 grid gap-3 sm:grid-cols-3">
          {(Object.keys(FARES) as FareFamily[]).map((k) => (
            <button
              key={k}
              onClick={() => onChoose(f, k)}
              aria-pressed={selected === k}
              className={`text-left rounded-2xl border p-4 transition-all hover:-translate-y-0.5 ${selected === k ? "border-teal-deep ring-2 ring-teal-deep" : k === "classic" ? "border-apricot bg-card" : "border-border bg-card hover:border-teal-deep"}`}
              data-testid={`button-fare-${f.id}-${k}`}
            >
              <div className="flex items-baseline justify-between">
                <span className="font-medium">{FARES[k].label}</span>
                {k === "classic" && <span className="text-[0.65rem] uppercase tracking-wider text-apricot">Most chosen</span>}
              </div>
              <div className="font-display text-2xl mt-1">{fmtMoney(farePrice(f, cabin, k))}</div>
              <ul className="mt-3 space-y-1.5 text-sm text-muted-foreground">
                {FARES[k].perks.map((perk, i) => (
                  <li key={perk} className="flex gap-2">
                    {i === 0 ? <Luggage className="h-4 w-4 shrink-0 text-teal-deep" /> : <Check className="h-4 w-4 shrink-0 text-teal-deep" />}
                    {perk}
                  </li>
                ))}
              </ul>
              <div className="mt-4 text-sm font-medium text-teal-deep">Select {FARES[k].label}</div>
            </button>
          ))}
        </div>
      )}
    </li>
  );
}
