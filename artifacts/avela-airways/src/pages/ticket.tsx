import { useEffect, useRef } from "react";
import { Link, useParams, useSearch } from "wouter";
import { ArrowLeft, CheckCircle2, Printer, SearchX, XCircle } from "lucide-react";
import { Logo } from "@/components/layout";
import { usePageMeta } from "@/lib/meta";
import { useBookings, type Booking, type Passenger } from "@/lib/storage";
import { CABINS, FARES, airportBy, fmtDate, fmtDuration, fmtMoney, fmtTime, seedInt, type Selection } from "@/lib/data";
import { fmtCurrency, fmtStamp } from "@/lib/travel";
import { useCancelFlow } from "./trips";

function Barcode({ value }: { value: string }) {
  const bars: { x: number; w: number }[] = [];
  let x = 0;
  for (let i = 0; i < 46; i++) {
    const w = 1 + seedInt(value + i, 3);
    if (i % 2 === 0) bars.push({ x, w });
    x += w + 1;
  }
  return (
    <svg viewBox={`0 0 ${x} 40`} preserveAspectRatio="none" className="w-full h-12" role="img" aria-label={`Barcode ${value}`}>
      {bars.map((b, i) => <rect key={i} x={b.x} y="0" width={b.w} height="40" className="fill-teal-ink" />)}
    </svg>
  );
}

function seatFor(b: Booking, pi: number, si: number) {
  const n = seedInt(`${b.reference}${si}`, 1000);
  if (b.cabin === "business") return `${2 + (n % 5)}${"ADGK"[(n + pi) % 4]}`;
  if (b.cabin === "premium") return `${11 + (n % 4)}${"ACDFHK"[(n + pi) % 6]}`;
  return `${19 + (n % 18) + Math.floor((pi + (n % 6)) / 6)}${"ABCDEF"[(n + pi) % 6]}`;
}

function Pass({ b, p, pi, seg, si }: { b: Booking; p: Passenger; pi: number; seg: Selection; si: number }) {
  const f = seg.flight;
  const void_ = b.status === "cancelled";
  const seat = seatFor(b, pi, si);
  const board = fmtTime((f.departMin - 40 + 1440) % 1440);
  const zone = b.cabin === "business" ? "1" : b.cabin === "premium" ? "2" : String(3 + (seedInt(seat, 2)));
  const code = `${b.reference}${f.from}${f.to}${seat}`;
  return (
    <article className="print-break relative min-w-0 rounded-[1.75rem] overflow-hidden bg-card border border-border shadow-xl shadow-teal-deep/10 grid md:grid-cols-[minmax(0,1fr)_15rem] rise" aria-label={`Boarding pass for ${p.first} ${p.last}, ${airportBy(f.from)?.city} to ${airportBy(f.to)?.city}`} data-testid={`ticket-${pi}-${si}`}>
      {void_ && (
        <div className="absolute inset-0 z-10 grid place-items-center pointer-events-none">
          <span className="border-4 border-destructive text-destructive font-display text-5xl md:text-7xl px-6 py-2 rounded-xl rotate-[-12deg] bg-card/70">VOID</span>
        </div>
      )}
      <div className="min-w-0 p-6 sm:p-7">
        <div className="flex items-center justify-between">
          <Logo />
          <span className="text-[0.65rem] uppercase tracking-[0.24em] text-muted-foreground">Boarding pass</span>
        </div>
        <div className="mt-6 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2 sm:gap-3">
          <div className="min-w-0">
            <div className="font-display text-5xl sm:text-7xl leading-none text-teal-deep">{f.from}</div>
            <div className="text-sm text-muted-foreground mt-1">{airportBy(f.from)?.city}</div>
          </div>
          <div className="pb-6 text-center text-xs text-muted-foreground">
            <svg width="70" height="20" viewBox="0 0 70 20" aria-hidden="true" className="mx-auto">
              <path d="M2 18 Q35 -6 68 18" fill="none" strokeDasharray="3 4" className="stroke-apricot" strokeWidth="2" />
            </svg>
            {fmtDuration(f.durationMin)}{f.via ? ` via ${f.via}` : ""}
          </div>
          <div className="min-w-0 text-right">
            <div className="font-display text-5xl sm:text-7xl leading-none text-teal-deep">{f.to}</div>
            <div className="text-sm text-muted-foreground mt-1">{airportBy(f.to)?.city}</div>
          </div>
        </div>
        <dl className="mt-7 grid grid-cols-2 sm:grid-cols-4 gap-y-4 gap-x-6 text-sm">
          {[
            ["Passenger", `${p.title} ${p.first} ${p.last}`.toUpperCase()],
            ["Flight", f.flightNos.join(" / ")],
            ["Date", fmtDate(f.date, { day: "2-digit", month: "short", year: "numeric" })],
            ["Departs", fmtTime(f.departMin)],
            ["Boarding", board],
            ["Seat", seat],
            ["Zone", zone],
            ["Cabin", `${CABINS[b.cabin].label}, ${FARES[seg.fare].label}`],
          ].map(([k, v], i) => (
            <div key={k} className={i === 0 ? "col-span-2" : ""}>
              <dt className="text-[0.65rem] uppercase tracking-[0.18em] text-muted-foreground">{k}</dt>
              <dd className={`mt-0.5 font-medium ${k === "Seat" || k === "Departs" || k === "Boarding" ? "font-display text-2xl" : ""} ${k === "Flight" ? "font-mono" : ""}`}>{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="relative min-w-0 bg-teal-deep text-cream p-6 flex flex-col justify-between gap-5">
        <div className="absolute -left-[9px] top-0 bottom-0 w-[18px] perforation hidden md:block" aria-hidden="true" />
        <div className="absolute -top-[9px] left-0 right-0 h-[18px] md:hidden" style={{ backgroundImage: "radial-gradient(circle, hsl(var(--background)) 6px, transparent 6.5px)", backgroundSize: "18px 100%" }} aria-hidden="true" />
        <div>
          <div className="text-[0.65rem] uppercase tracking-[0.2em] text-apricot">{si === 0 ? "Outbound" : "Return"}</div>
          <div className="font-display text-3xl mt-1">{f.from} <span className="text-apricot">to</span> {f.to}</div>
          <div className="text-sm text-cream/70 mt-1">{p.first} {p.last}</div>
          <div className="mt-3 flex gap-6 text-sm">
            <div><div className="text-[0.6rem] uppercase tracking-widest text-cream/60">Seat</div><div className="font-display text-2xl">{seat}</div></div>
            <div><div className="text-[0.6rem] uppercase tracking-widest text-cream/60">Board</div><div className="font-display text-2xl">{board}</div></div>
          </div>
        </div>
        <div className="rounded-xl bg-cream p-3">
          <Barcode value={code} />
          <div className="text-center font-mono text-[0.65rem] text-teal-ink mt-1 tracking-widest">{code}</div>
        </div>
      </div>
    </article>
  );
}

export default function TicketPage() {
  const { reference = "" } = useParams<{ reference: string }>();
  const qs = useSearch();
  const isNew = new URLSearchParams(qs).get("new") === "1";
  const { bookings } = useBookings();
  const ref = reference.toUpperCase();
  const b = bookings.find((x) => x.reference === ref);
  const { ask, dialog } = useCancelFlow();
  const headRef = useRef<HTMLHeadingElement>(null);
  usePageMeta(b ? `${b.source === "real-fare" ? "Virtual reservation" : "Tickets"} ${b.reference}` : "Ticket not found", b?.source === "real-fare" ? "Your saved virtual reservation summary." : "Your Avela Airways boarding passes, ready to print.");
  useEffect(() => {
    headRef.current?.focus();
  }, []);

  if (!b) {
    return (
      <div className="mx-auto max-w-xl px-4 py-24 text-center">
        <SearchX className="h-12 w-12 mx-auto text-apricot" />
        <h1 ref={headRef} tabIndex={-1} className="font-display text-4xl mt-5 outline-none">We can't find booking {ref || "that"}</h1>
        <p className="text-muted-foreground mt-3">Tickets live only in the browser where they were booked. It may have been removed, or booked on another device.</p>
        <div className="mt-7 flex justify-center gap-3 flex-wrap">
          <Link href="/trips" className="rounded-full bg-teal-deep text-cream px-6 py-3" data-testid="link-trips">Go to My trips</Link>
          <Link href="/flights" className="rounded-full border border-teal-deep px-6 py-3" data-testid="link-search">Search flights</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 pt-10">
      {dialog}
      <Link href="/trips" className="no-print text-sm inline-flex items-center gap-1.5 hover:text-apricot" data-testid="link-back-trips"><ArrowLeft className="h-4 w-4" /> My trips</Link>
      {isNew && b.status === "confirmed" && (
        <div role="status" className="no-print mt-5 rounded-2xl bg-teal-deep/10 border border-teal-deep/30 p-4 flex gap-3 rise">
          <CheckCircle2 className="h-5 w-5 text-teal-deep shrink-0 mt-0.5" />
          <p className="text-sm"><strong>{b.source === "real-fare" ? "Your virtual reservation is saved on this device." : "Your booking is confirmed. Your tickets are ready."}</strong></p>
        </div>
      )}
      <div className="mt-6 flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="text-xs uppercase tracking-[0.3em] text-apricot">{b.source === "real-fare" ? "Virtual reservation reference" : "Booking reference"}</p>
          <h1 ref={headRef} tabIndex={-1} className="font-mono text-5xl md:text-6xl tracking-[0.12em] mt-1 outline-none" data-testid="text-reference">{b.reference}</h1>
          <p className="text-muted-foreground mt-2 text-sm" data-testid="text-ticket-summary">
            {b.status === "cancelled" ? <span className="text-destructive font-medium">{b.source === "real-fare" ? "Cancelled locally." : "Cancelled. These passes are void."}</span> : b.source === "real-fare" ? "Saved locally · virtual reservation" : "Demo booking confirmed"} · {b.passengers.length} traveller{b.passengers.length > 1 ? "s" : ""} · {b.source === "real-fare" ? "1 provider quote" : `${b.segments.length} flight${b.segments.length > 1 ? "s" : ""}`} · {b.source === "real-fare" ? "indicative amount" : "total"} {b.currency ? fmtCurrency(b.total, b.currency) : fmtMoney(b.total)}
          </p>
        </div>
        <div className="no-print flex gap-3 flex-wrap">
          <button onClick={() => window.print()} className="rounded-full bg-apricot text-teal-ink font-semibold px-5 py-3 flex items-center gap-2 hover:brightness-105" data-testid="button-print">
            <Printer className="h-4 w-4" /> {b.source === "real-fare" ? "Print reservation summary" : "Print or save PDF"}
          </button>
          {b.status === "confirmed" && (
            <button onClick={() => ask(b, "cancel")} className="rounded-full border border-input px-5 py-3 flex items-center gap-2 hover:border-destructive hover:text-destructive" data-testid="button-cancel-booking">
              <XCircle className="h-4 w-4" /> {b.source === "real-fare" ? "Cancel virtual reservation" : "Cancel booking"}
            </button>
          )}
        </div>
      </div>
      <div className="mt-10 space-y-12">
        {b.source === "real-fare" && b.fareOffer ? (
          <section aria-labelledby="virtual-itinerary-title" className="overflow-hidden rounded-[1.75rem] border border-border bg-card shadow-sm shadow-teal-deep/5">
            <div className="bg-teal-deep px-6 py-5 text-cream sm:px-8">
              <p className="text-xs uppercase tracking-[0.24em] text-apricot">Saved fare quote</p>
              <h2 id="virtual-itinerary-title" className="font-display text-3xl mt-2">{b.fareOffer.airlineName} · {b.fareOffer.flightNumber}</h2>
              <p className="font-display text-2xl mt-4">{airportBy(b.fareOffer.origin)?.city ?? b.fareOffer.origin} <span className="text-apricot">to</span> {airportBy(b.fareOffer.destination)?.city ?? b.fareOffer.destination}</p>
            </div>
            <div className="p-6 sm:p-8">
              <dl className="grid gap-4 sm:grid-cols-2 text-sm">
                <div><dt className="text-xs uppercase tracking-wider text-muted-foreground">Departs</dt><dd className="mt-1 font-medium">{fmtStamp(b.fareOffer.departureAt)}</dd></div>
                {b.fareOffer.returnAt && <div><dt className="text-xs uppercase tracking-wider text-muted-foreground">Returns</dt><dd className="mt-1 font-medium">{fmtStamp(b.fareOffer.returnAt)}</dd></div>}
                <div><dt className="text-xs uppercase tracking-wider text-muted-foreground">Stops</dt><dd className="mt-1 font-medium">{b.fareOffer.transfers === 0 ? "Nonstop" : `${b.fareOffer.transfers} stop${b.fareOffer.transfers === 1 ? "" : "s"}`}</dd></div>
                <div><dt className="text-xs uppercase tracking-wider text-muted-foreground">Indicative fare</dt><dd className="mt-1 font-display text-2xl">{fmtCurrency(b.fareOffer.price, b.fareOffer.currency)}</dd></div>
              </dl>
              <p className="mt-6 rounded-xl border border-apricot/40 bg-apricot/10 p-4 text-sm leading-relaxed" data-testid="notice-saved-virtual">Virtual reservation, saved in this browser only. This page is a saved quote summary—not a ticket or boarding pass. The airline has not been contacted, the fare is not held, and no payment was taken.</p>
              <a href={b.fareOffer.url} target="_blank" rel="noopener noreferrer nofollow" className="no-print mt-4 inline-flex min-h-11 items-center text-sm text-teal-deep underline underline-offset-4" data-testid="link-current-provider-offer">Check the current offer with the provider</a>
            </div>
          </section>
        ) : b.segments.map((seg, si) => (
          <section key={si} aria-labelledby={`seg-${si}`}>
            <h2 id={`seg-${si}`} className="font-display text-2xl mb-4">
              {si === 0 ? "Outbound" : "Return"} · {fmtDate(seg.flight.date, { weekday: "long", day: "numeric", month: "long" })}
            </h2>
            <div className="space-y-6">
              {b.passengers.map((p, pi) => <Pass key={pi} b={b} p={p} pi={pi} seg={seg} si={si} />)}
            </div>
          </section>
        ))}
      </div>
      {b.source !== "real-fare" && <p className="mt-10 text-xs text-muted-foreground max-w-2xl">Times shown are local. Arrive at the airport two hours before departure, gates close 20 minutes before.</p>}
    </div>
  );
}
