import { useMemo, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { CalendarDays, ExternalLink, Radar, Info, AlertTriangle, KeyRound, LoaderCircle, SearchX } from "lucide-react";
import { useGetRealFares, getGetRealFaresQueryKey, getGetRealFaresQueryOptions, type GetRealFaresParams } from "@workspace/api-client-react";
import { addDays, CABINS, airportBy, fmtDate, MAX_DAYS_AHEAD, serializeSearch, todayYmd, type SearchParams } from "@/lib/data";
import { fmtCurrency, fmtStamp, problemOf, withMode } from "@/lib/travel";
import { saveFareDraft } from "@/lib/storage";
import { RetryButton } from "./retry-button";

type DateCandidate = { search: SearchParams; params: GetRealFaresParams };
type DateSearchRange = "none" | "nearby" | "week";

function dateCandidates(p: SearchParams, offsets: number[]): DateCandidate[] {
  const today = todayYmd();
  const latest = addDays(today, MAX_DAYS_AHEAD);
  return offsets.flatMap((offset) => {
    const depart = addDays(p.depart, offset);
    const ret = p.trip === "return" ? addDays(p.ret, offset) : undefined;
    if (depart < today || depart > latest || (ret && (ret < depart || ret > latest))) return [];
    const search: SearchParams = { ...p, depart, ...(ret ? { ret } : {}) };
    const params: GetRealFaresParams = {
      from: p.from,
      to: p.to,
      depart,
      ...(ret ? { ret } : {}),
      adults: p.adults,
      children: p.children,
      cabin: p.cabin,
    };
    return [{ search, params }];
  });
}

export function RealFares({ p, onEditSearch }: { p: SearchParams; onEditSearch: () => void }) {
  const [, setLocation] = useLocation();
  const params: GetRealFaresParams = { from: p.from, to: p.to, depart: p.depart, ...(p.trip === "return" ? { ret: p.ret } : {}), adults: p.adults, children: p.children, cabin: p.cabin };
  const key = JSON.stringify(params);
  const [requested, setRequested] = useState<string | null>(null);
  const [dateSearchKey, setDateSearchKey] = useState<string | null>(null);
  const [dateSearchRange, setDateSearchRange] = useState<DateSearchRange>("none");
  const [saveError, setSaveError] = useState("");
  const q = useGetRealFares(params, { query: { enabled: requested === key, retry: false, staleTime: 10 * 60_000, queryKey: getGetRealFaresQueryKey(params) } });
  type FareChoice = NonNullable<typeof q.data>["offers"][number];
  const active = requested === key || q.data !== undefined;
  const supported = p.adults === 1 && p.children === 0 && p.cabin === "economy";
  const nearbyDates = useMemo(() => {
    return dateCandidates(p, [-3, -2, -1, 1, 2, 3]);
  }, [p.from, p.to, p.depart, p.ret, p.trip, p.adults, p.children, p.cabin]);
  const widerDates = useMemo(() => dateCandidates(p, [-7, -6, -5, -4, 4, 5, 6, 7]), [p.from, p.to, p.depart, p.ret, p.trip, p.adults, p.children, p.cabin]);
  const allDateCandidates = [...nearbyDates, ...widerDates];
  const dateQueries = useQueries({
    queries: allDateCandidates.map(({ params: dateParams }, index) => getGetRealFaresQueryOptions(dateParams, {
      query: {
        enabled: supported && dateSearchKey === key && (
          dateSearchRange === "nearby"
            ? index < nearbyDates.length
            : dateSearchRange === "week" && index >= nearbyDates.length
        ),
        retry: false,
        staleTime: 10 * 60_000,
      },
    })),
  });
  const nearbyQueries = dateQueries.slice(0, nearbyDates.length);
  const widerQueries = dateQueries.slice(nearbyDates.length);
  const searchActive = supported && dateSearchKey === key;
  const nearbySearched = searchActive && dateSearchRange !== "none";
  const widerSearched = searchActive && dateSearchRange === "week";
  const checkingNearby = nearbySearched && dateSearchRange === "nearby" && nearbyQueries.some((result) => result.isFetching);
  const checkingWider = widerSearched && widerQueries.some((result) => result.isFetching);
  const nearbyHasErrors = nearbyQueries.some((result) => result.isError);
  const widerHasErrors = widerQueries.some((result) => result.isError);
  const availableFor = (candidates: DateCandidate[], results: typeof dateQueries) =>
    candidates.flatMap((candidate, index) => {
      const offers = results[index]?.data?.offers ?? [];
      if (!offers.length) return [];
      const lowest = offers.reduce((best, offer) => offer.price < best.price ? offer : best);
      return [{ candidate, lowest, offerCount: offers.length }];
    });
  const nearbyAvailable = availableFor(nearbyDates, nearbyQueries);
  const widerAvailable = availableFor(widerDates, widerQueries);
  const nearbyExhausted = nearbySearched && !checkingNearby && !nearbyHasErrors && nearbyAvailable.length === 0;
  const widerExhausted = widerSearched && !checkingWider && !widerHasErrors && widerAvailable.length === 0;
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
  const selectDate = (candidate: DateCandidate) => {
    setSaveError("");
    setRequested(JSON.stringify(candidate.params));
    setDateSearchKey(null);
    setDateSearchRange("none");
    setLocation(`/flights?${withMode(serializeSearch(candidate.search), "real")}`);
  };
  const switchToDemo = () => setLocation(`/flights?${withMode(serializeSearch(p), "demo")}`);
  const renderDateOptions = (items: { candidate: DateCandidate; lowest: FareChoice; offerCount: number }[], testId: string) => (
    <ul className="mt-3 grid gap-2 sm:grid-cols-2" data-testid={testId}>
      {items.map(({ candidate, lowest, offerCount }) => (
        <li key={JSON.stringify(candidate.params)}>
          <button
            type="button"
            onClick={() => selectDate(candidate)}
            className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border border-teal-deep/20 bg-background px-4 py-3 text-left transition-colors hover:border-teal-deep hover:bg-secondary"
            data-testid={`button-nearby-date-${candidate.params.depart}`}
          >
            <span>
              <span className="block font-medium">
                {fmtDate(candidate.params.depart)}
                {candidate.params.ret && ` – ${fmtDate(candidate.params.ret)}`}
              </span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{offerCount} quote{offerCount === 1 ? "" : "s"}</span>
            </span>
            <span className="shrink-0 text-right">
              <span className="block text-xs text-muted-foreground">from</span>
              <span className="font-display text-xl">{fmtCurrency(lowest.price, lowest.currency)}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );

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
          <p className="text-sm text-muted-foreground mt-1">{problem?.error ?? "Something went wrong on the way."}</p>
          {problem?.code === "missing_credentials" && <p className="mt-3 text-sm text-muted-foreground">After the site owner adds the token in Replit Secrets and restarts the API, try again here.</p>}
          <RetryButton retryAfter={problem?.code === "missing_credentials" ? 0 : problem?.retryAfter ?? 0} onRetry={() => q.refetch()} testId="button-retry-fares" />
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={switchToDemo} className="min-h-11 rounded-full bg-teal-deep px-4 py-2 text-sm text-cream" data-testid="button-error-to-demo">Continue with Avela demo</button>
            <button type="button" onClick={onEditSearch} className="min-h-11 rounded-full border border-teal-deep px-4 py-2 text-sm" data-testid="button-error-edit-search">Change route or dates</button>
          </div>
        </div>
      ) : q.data && q.data.offers.length === 0 ? (
        <div className="mt-6 rounded-[1.5rem] border border-dashed border-input bg-card/60 p-8 text-center" data-testid="status-fares-empty">
          <SearchX className="h-9 w-9 mx-auto text-apricot" aria-hidden="true" />
          <h2 className="font-display text-2xl mt-3">No cached quotes for these dates</h2>
          <p className="text-sm text-muted-foreground mt-1 max-w-md mx-auto">No recent fare quotes were found for this route and date.</p>
          <p className="text-xs text-muted-foreground mt-3">Source {q.data.source}, checked {fmtStamp(q.data.retrievedAt)}.</p>
          <div className="mt-5 border-t border-border/70 pt-4">
            {nearbyDates.length > 0 && !nearbySearched && (
              <>
                <p className="text-sm text-foreground/80">Check dates up to three days either side.</p>
                <button
                  type="button"
                  onClick={() => { setDateSearchKey(key); setDateSearchRange("nearby"); }}
                  className="mt-3 inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-teal-deep px-5 py-2.5 text-sm font-medium text-cream transition-colors hover:brightness-110"
                  data-testid="button-find-nearby-fares"
                >
                  <CalendarDays className="h-4 w-4" aria-hidden="true" />
                  Find nearby dates
                </button>
              </>
            )}
            {nearbySearched && (
              <div className="mt-3 text-left" aria-busy={checkingNearby} data-testid="nearby-fares-results">
                <h3 className="font-display text-xl">Dates within three days</h3>
                {checkingNearby && (
                  <p className="mt-4 flex items-center justify-center gap-2 text-sm text-muted-foreground" role="status" data-testid="status-nearby-fares-loading">
                    <LoaderCircle className="h-4 w-4 animate-spin text-teal-deep" aria-hidden="true" />
                    Checking dates…
                  </p>
                )}
                {nearbyAvailable.length > 0 && renderDateOptions(nearbyAvailable, "list-nearby-fares")}
                {nearbyExhausted && <p className="mt-3 text-sm text-muted-foreground" role="status">No quotes were found within three days.</p>}
                {!checkingNearby && nearbyHasErrors && (
                  <div className="mt-3" role="status">
                    <p className="text-sm text-muted-foreground">{nearbyAvailable.length ? "Some dates could not be checked." : "Nearby dates could not be checked."}</p>
                    <RetryButton
                      retryAfter={Math.max(0, ...nearbyQueries.filter((result) => result.isError).map((result) => problemOf(result.error)?.retryAfter ?? 0))}
                      onRetry={() => Promise.all(nearbyQueries.filter((result) => result.isError).map((result) => result.refetch()))}
                      testId="button-retry-nearby-fares"
                    />
                  </div>
                )}
              </div>
            )}
            {nearbyExhausted && widerDates.length > 0 && !widerSearched && (
              <div className="mt-4">
                <p className="text-sm text-foreground/80">Try dates four to seven days farther away.</p>
                <button
                  type="button"
                  onClick={() => setDateSearchRange("week")}
                  className="mt-3 inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-teal-deep px-5 py-2.5 text-sm font-medium text-teal-deep transition-colors hover:bg-secondary"
                  data-testid="button-find-wider-fares"
                >
                  <CalendarDays className="h-4 w-4" aria-hidden="true" />
                  Search a wider date range
                </button>
              </div>
            )}
            {widerSearched && (
              <div className="mt-4 border-t border-border/70 pt-4 text-left" aria-busy={checkingWider} data-testid="wider-fares-results">
                <h3 className="font-display text-xl">Dates four to seven days away</h3>
                {checkingWider && (
                  <p className="mt-4 flex items-center justify-center gap-2 text-sm text-muted-foreground" role="status" data-testid="status-wider-fares-loading">
                    <LoaderCircle className="h-4 w-4 animate-spin text-teal-deep" aria-hidden="true" />
                    Checking more dates…
                  </p>
                )}
                {widerAvailable.length > 0 && renderDateOptions(widerAvailable, "list-wider-fares")}
                {widerExhausted && <p className="mt-3 text-sm text-muted-foreground" role="status">No quotes were found in this wider date range.</p>}
                {!checkingWider && widerHasErrors && (
                  <div className="mt-3" role="status">
                    <p className="text-sm text-muted-foreground">{widerAvailable.length ? "Some dates could not be checked." : "The wider date search could not be completed."}</p>
                    <RetryButton
                      retryAfter={Math.max(0, ...widerQueries.filter((result) => result.isError).map((result) => problemOf(result.error)?.retryAfter ?? 0))}
                      onRetry={() => Promise.all(widerQueries.filter((result) => result.isError).map((result) => result.refetch()))}
                      testId="button-retry-wider-fares"
                    />
                  </div>
                )}
              </div>
            )}
            <div className="mt-5 flex flex-wrap justify-center gap-2 border-t border-border/70 pt-4">
              <button type="button" onClick={onEditSearch} className="min-h-11 rounded-full border border-teal-deep px-4 py-2 text-sm" data-testid="button-empty-edit-search">Change route or dates</button>
              <button type="button" onClick={switchToDemo} className="min-h-11 rounded-full bg-teal-deep px-4 py-2 text-sm text-cream" data-testid="button-empty-to-demo">Continue with Avela demo</button>
            </div>
          </div>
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
