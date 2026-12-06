import { useState } from "react";
import { useLocation } from "wouter";
import { ExternalLink, Radar, Info, AlertTriangle, KeyRound, SearchX } from "lucide-react";
import { useGetRealFares, getGetRealFaresQueryKey, type GetRealFaresParams } from "@workspace/api-client-react";
import { CABINS, airportBy, fmtDate, serializeSearch, type SearchParams } from "@/lib/data";
import { fmtCurrency, fmtStamp, problemOf } from "@/lib/travel";
import { saveFareDraft } from "@/lib/storage";
import { RetryButton } from "./retry-button";

export function RealFares({ p }: { p: SearchParams }) {
  const [, setLocation] = useLocation();
  const params: GetRealFaresParams = { from: p.from, to: p.to, depart: p.depart, ...(p.trip === "return" ? { ret: p.ret } : {}), adults: p.adults, children: p.children, cabin: p.cabin };
  const key = JSON.stringify(params);
  const [requested, setRequested] = useState<string | null>(null);
  const [saveError, setSaveError] = useState("");
  const active = requested === key;
  const q = useGetRealFares(params, { query: { enabled: active, retry: false, staleTime: 10 * 60_000, queryKey: getGetRealFaresQueryKey(params) } });
  const supported = p.adults === 1 && p.children === 0 && p.cabin === "economy";
  const problem = problemOf(q.error);
  const scope = p.trip === "return" ? "round trip" : "one way";
  const from = airportBy(p.from)?.city ?? p.from;
  const to = airportBy(p.to)?.city ?? p.to;
  const continueVirtually = (offer: NonNullable<typeof q.data>["offers"][number]) => {
    setSaveError("");
    if (!saveFareDraft(offer)) {
      setSaveError("This browser could not save the virtual reservation draft. Enable site storage and try again.");
      return;
    }
    setLocation("/booking");
  };

  return (
    <section className="mt-8" aria-labelledby="real-h">
      <h1 id="real-h" className="font-display text-3xl sm:text-4xl">Real fares, {from} to {to}</h1>
      <p className="text-muted-foreground mt-1 max-w-2xl">Cached quotes from an external fare provider for real airlines. Avela does not sell these. Prices are indicative and can change or vanish before you reach the provider.</p>

      {!supported ? (
        <div className="mt-6 rounded-2xl border border-apricot/60 bg-apricot/10 p-5" role="status" data-testid="status-fares-unsupported">
          <p className="font-medium flex gap-2"><Info className="h-5 w-5 text-apricot shrink-0" />Real fare comparison covers one adult in economy only.</p>
          <p className="text-sm text-muted-foreground mt-1">Your search is for {p.adults} adult{p.adults > 1 ? "s" : ""}{p.children ? `, ${p.children} child${p.children > 1 ? "ren" : ""}` : ""} in {CABINS[p.cabin].label}. The provider only returns single-adult economy quotes, so we would rather show nothing than scale a price we cannot verify.</p>
          <div className="mt-4 flex flex-wrap gap-2">
             <button onClick={() => setLocation(`/flights?${serializeSearch({ ...p, adults: 1, children: 0, cabin: "economy" })}`)} className="min-h-11 rounded-full bg-teal-deep text-cream px-4 py-2 text-sm" data-testid="button-fares-adjust">Compare for 1 adult, economy</button>
             <button onClick={() => setLocation(`/flights?${serializeSearch(p)}&mode=demo`)} className="min-h-11 rounded-full border border-teal-deep px-4 py-2 text-sm" data-testid="button-fares-to-demo">Use the Avela demo instead</button>
          </div>
        </div>
      ) : !active ? (
        <div className="mt-6 rounded-[1.5rem] border border-dashed border-input bg-card/70 p-7 text-center">
          <Radar className="h-9 w-9 mx-auto text-apricot" aria-hidden="true" />
          <p className="mt-3 max-w-md mx-auto text-sm text-muted-foreground">We only contact the fare provider when you ask. One adult, economy, {scope}, departing {fmtDate(p.depart)}{p.trip === "return" ? `, returning ${fmtDate(p.ret)}` : ""}.</p>
          <button onClick={() => setRequested(key)} className="mt-5 rounded-full bg-apricot text-teal-ink font-semibold px-6 py-3" data-testid="button-fetch-fares">Check real fares</button>
        </div>
      ) : q.isLoading ? (
        <ul className="mt-6 space-y-3" aria-busy="true" aria-label="Loading real fares">{[0, 1, 2].map((i) => <li key={i} className="h-28 rounded-[1.5rem] bg-muted animate-pulse" />)}</ul>
      ) : q.isError ? (
        <div className="mt-6 rounded-2xl border border-destructive/40 bg-destructive/5 p-5" role="alert" data-testid="status-fares-error">
          {problem?.code === "missing_credentials" ? (
            <p className="font-medium flex gap-2"><KeyRound className="h-5 w-5 text-destructive shrink-0" />Real fare lookup is not configured on this server yet.</p>
          ) : (
            <p className="font-medium flex gap-2"><AlertTriangle className="h-5 w-5 text-destructive shrink-0" />{problem?.code === "rate_limit" ? "The fare provider asked us to wait a moment." : problem?.code === "unsupported_query" ? "The provider does not support this search." : "We could not reach the fare provider."}</p>
          )}
          <p className="text-sm text-muted-foreground mt-1">{problem?.error ?? "Something went wrong on the way."} The Avela demo still works if you want to try booking a fictional ticket.</p>
          {problem?.code === "missing_credentials" && <p className="mt-3 text-sm text-muted-foreground">After the site owner adds the token in Replit Secrets and restarts the API, try again here.</p>}
          <RetryButton retryAfter={problem?.code === "missing_credentials" ? 0 : problem?.retryAfter ?? 0} onRetry={() => q.refetch()} testId="button-retry-fares" />
        </div>
      ) : q.data && q.data.offers.length === 0 ? (
        <div className="mt-6 rounded-[1.5rem] border border-dashed border-input bg-card/60 p-8 text-center" data-testid="status-fares-empty">
          <SearchX className="h-9 w-9 mx-auto text-apricot" aria-hidden="true" />
          <h2 className="font-display text-2xl mt-3">No cached quotes for these dates</h2>
          <p className="text-sm text-muted-foreground mt-1 max-w-md mx-auto">The provider has nothing recent for this route. Try other dates, or check later.</p>
          <p className="text-xs text-muted-foreground mt-3">Source {q.data.source}, checked {fmtStamp(q.data.retrievedAt)}.</p>
        </div>
      ) : q.data ? (
        <>
          {saveError && <p role="alert" className="mt-4 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{saveError}</p>}
          <div className="mt-6 rounded-2xl bg-sand/60 border border-border p-4 text-sm" data-testid="text-fares-notice">
            <p><strong>Source:</strong> {q.data.source} · <strong>Retrieved:</strong> {fmtStamp(q.data.retrievedAt)}</p>
            <p className="mt-1 text-muted-foreground">{q.data.notice}</p>
            <p className="mt-1 text-muted-foreground">Each price is for one adult, {scope}, in the currency the provider returned. Cached and indicative, not a guaranteed quote. Taxes, baggage and cabin are not verified by Avela.</p>
          </div>
          <ul className="mt-4 space-y-3">
            {q.data.offers.map((o, i) => (
              <li key={`${o.airlineCode}${o.flightNumber}${o.departureAt}${i}`} className="rounded-[1.5rem] border border-border bg-card p-5 grid gap-4 sm:grid-cols-[1fr_auto] items-center rise" style={{ animationDelay: `${i * 40}ms`, animationDuration: ".4s" }} data-testid={`card-real-fare-${i}`}>
                <div>
                  <div className="text-sm"><span className="font-medium">{o.airlineName}</span> <span className="font-mono text-muted-foreground">{o.airlineCode} {o.flightNumber}</span></div>
                  <div className="font-display text-xl mt-1">{o.origin} → {o.destination}</div>
                  <div className="text-sm text-muted-foreground mt-1">
                    Departs {fmtStamp(o.departureAt)}{o.returnAt ? ` · Returns ${fmtStamp(o.returnAt)}` : ""} · {o.transfers === 0 ? "Nonstop" : `${o.transfers} stop${o.transfers > 1 ? "s" : ""}`}
                  </div>
                </div>
                <div className="sm:text-right">
                  <div className="text-xs text-muted-foreground">1 adult, {scope}, indicative</div>
                  <div className="font-display text-3xl" data-testid={`text-real-price-${i}`}>{fmtCurrency(o.price, o.currency)}</div>
                  <div className="mt-2 flex flex-wrap gap-3 sm:justify-end">
                    <button type="button" onClick={() => continueVirtually(o)} className="min-h-11 rounded-full bg-teal-deep px-4 py-2 text-sm font-medium text-cream hover:brightness-110" data-testid={`button-virtual-reservation-${i}`}>
                      Continue virtually
                    </button>
                    <a href={o.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-11 items-center gap-1.5 text-sm underline underline-offset-4 text-teal-deep" data-testid={`link-provider-${i}`}>
                      View on provider site <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /><span className="sr-only">(opens in a new tab)</span>
                    </a>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}
