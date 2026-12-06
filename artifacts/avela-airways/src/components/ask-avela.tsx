import { useEffect, useRef, useState, type FormEvent } from "react";
import { useSendAssistantMessage, type RealFare } from "@workspace/api-client-react";
import type { AssistantMessageInput, AssistantSource } from "@workspace/api-client-react";
import { ArrowUp, Check, ChevronDown, ExternalLink, LoaderCircle, Maximize2, MessageCircle, Minimize2, RotateCcw, Sparkles, Trash2, X } from "lucide-react";
import { useLocation } from "wouter";
import { airportBy } from "@/lib/data";
import { fmtCurrency, fmtStamp } from "@/lib/travel";
import { saveFareDraft } from "@/lib/storage";

type RequestStatus = { code: number; text: string } | null;

type ChatLine = {
  id: number;
  role: "user" | "assistant";
  content: string;
  sources?: AssistantSource[];
  fareOptions?: RealFare[];
  requestStatus?: RequestStatus;
};

const SUGGESTION = "What should I know before planning a trip to Madeira?";

function likelyPassengerData(text: string) {
  const withoutDates = text.replace(
    /\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/.]\d{1,2}[/.]\d{2,4})\b/g,
    "",
  );
  return (
    /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(text) ||
    /(?:\+?\d[\d\s().-]{7,}\d)/.test(withoutDates) ||
    /\b(?:booking|reservation|ticket)\s*(?:reference|number|no\.?|#)?\s*[:#-]?\s*[A-Z0-9]{5,10}\b/i.test(text)
  );
}

function hasSpecificFareClaim(text: string) {
  return (
    /[€$£]\s*\d[\d,.]*/i.test(text) ||
    /\b\d[\d,.]*\s*(?:EUR|USD|GBP|euros?|dollars?|pounds?)\b/i.test(text) ||
    /\b(?:fares?|prices?|costs?)\s+(?:start|from|are|at|around|about)\s+\d[\d,.]*/i.test(text)
  );
}

function hasSpecificWeatherClaim(text: string) {
  return (
    /\b\d{1,2}\s?°\s?(?:C|F)?\b/i.test(text) ||
    /\b\d{1,2}\s?(?:degrees|%|mm|km\/h)\b/i.test(text) ||
    /\b(?:high|low|humidity|wind speed|precipitation)\s+(?:of\s+)?\d/i.test(text)
  );
}

function assistantFailureDetails(error: unknown) {
  const failure = error && typeof error === "object"
    ? error as { data?: unknown; headers?: { get?: (name: string) => string | null } }
    : {};
  const body = failure.data && typeof failure.data === "object"
    ? failure.data as { error?: unknown }
    : {};
  const message = typeof body.error === "string"
    ? body.error
    : "We couldn’t reach the assistant just now. Your message is still here; try again when you’re ready.";
  const retryHeader = failure.headers?.get?.("Retry-After");
  const retryAfter = retryHeader ? Number(retryHeader) : 0;
  return {
    message,
    retryAfter: Number.isFinite(retryAfter) ? Math.max(0, Math.min(86_400, retryAfter)) : 0,
  };
}

function formatRetryDelay(seconds: number) {
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return remainingSeconds ? `${minutes}m ${remainingSeconds}s` : `${minutes}m`;
}

function SourceChips({ sources }: { sources: AssistantSource[] }) {
  if (!sources.length) return null;
  return (
    <div className="mt-3 flex flex-wrap gap-2" aria-label="Answer sources">
      {sources.map((source, index) => {
        const content = (
          <>
            <Check className="h-3 w-3" aria-hidden="true" />
            <span>{source.label}</span>
            {source.url && <ExternalLink className="h-3 w-3 opacity-60" aria-hidden="true" />}
          </>
        );
        const className = "inline-flex max-w-full items-center gap-1.5 rounded-full border border-teal-deep/15 bg-teal-deep/[0.055] px-2.5 py-1 text-[0.72rem] font-medium text-teal-deep transition-colors hover:bg-teal-deep/10";
        return source.url ? (
          <a key={`${source.kind}-${index}`} href={source.url} target="_blank" rel="noreferrer" className={className} data-testid={`link-source-${index}`}>
            {content}
          </a>
        ) : (
          <span key={`${source.kind}-${index}`} className={className} data-testid={`chip-source-${index}`}>
            {content}
          </span>
        );
      })}
    </div>
  );
}

export function AskAvela() {
  const [, setLocation] = useLocation();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<ChatLine[]>([]);
  const [error, setError] = useState("");
  const [retryDelay, setRetryDelay] = useState(0);
  const [privacyError, setPrivacyError] = useState("");
  const [expandedStatusId, setExpandedStatusId] = useState<number | null>(null);
  const requestStatus = useRef<RequestStatus>(null);
  const mutation = useSendAssistantMessage({
    request: {
      onResponse: (response) => {
        requestStatus.current = {
          code: response.status,
          text: response.statusText || "Response received",
        };
      },
    },
  });
  const nextId = useRef(0);
  const scrollArea = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const lastUserTurn = useRef<ChatLine | null>(null);
  const conversationVersion = useRef(0);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    const openAssistant = () => {
      setExpanded(false);
      setOpen(true);
    };
    window.addEventListener("avela:open-assistant", openAssistant);
    return () => window.removeEventListener("avela:open-assistant", openAssistant);
  }, []);

  useEffect(() => {
    if (open && scrollArea.current) scrollArea.current.scrollTop = scrollArea.current.scrollHeight;
  }, [messages, mutation.isPending, open]);

  useEffect(() => {
    if (retryDelay <= 0) return;
    const timer = window.setTimeout(() => setRetryDelay((current) => Math.max(0, current - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [retryDelay]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        setExpanded(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  async function sendTurn(userLine: ChatLine, current: ChatLine[]) {
    setError("");
    setRetryDelay(0);
    setPrivacyError("");
    const version = conversationVersion.current;
    const turn = [...current, userLine];
    setMessages(turn);
    lastUserTurn.current = userLine;
    const apiMessages: AssistantMessageInput[] = turn
      .slice(-10)
      .map(({ role, content }) => ({ role, content }));
    requestStatus.current = null;
    try {
      const result = await mutation.mutateAsync({ data: { messages: apiMessages } });
      if (version !== conversationVersion.current) return;
      const status = requestStatus.current;
      const asksForFareData = /\b(?:fares?|flight prices?|ticket prices?|flight costs?|find (?:me )?(?:a )?flight|search flights?|compare flights?)\b/i.test(userLine.content);
      const asksForWeatherData = /\b(?:weather|forecast|temperature|rainfall|wind speed)\b/i.test(userLine.content);
      const hasFlightSource = result.sources.some((source) => source.kind === "flights");
      const hasWeatherSource = result.sources.some((source) => source.kind === "weather");
      const unavailableTopics = [
        asksForFareData && !hasFlightSource && hasSpecificFareClaim(result.reply) ? "current fare" : "",
        asksForWeatherData && !hasWeatherSource && hasSpecificWeatherClaim(result.reply) ? "current weather" : "",
      ].filter(Boolean);
      setMessages((existing) => [
        ...existing.map((message) => message.id === userLine.id ? { ...message, requestStatus: status } : message),
        {
          id: ++nextId.current,
          role: "assistant",
          content: unavailableTopics.length ? `No ${unavailableTopics.join(" or ")} details found.` : result.reply,
          sources: unavailableTopics.length ? [] : result.sources,
          fareOptions: unavailableTopics.length ? undefined : result.fareOptions,
        },
      ]);
    } catch (error) {
      if (version !== conversationVersion.current) return;
      const status = requestStatus.current;
      setMessages((existing) => existing.map((message) => message.id === userLine.id ? { ...message, requestStatus: status } : message));
      const details = assistantFailureDetails(error);
      setError(details.message);
      setRetryDelay(details.retryAfter);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || mutation.isPending || retryDelay > 0) return;
    if (likelyPassengerData(content)) {
      setPrivacyError("Remove contact details or booking references.");
      return;
    }
    setDraft("");
    void sendTurn({ id: ++nextId.current, role: "user", content }, messages);
  }

  function startSuggestion() {
    setDraft(SUGGESTION);
    setPrivacyError("");
    inputRef.current?.focus();
  }

  function retry() {
    if (!lastUserTurn.current || mutation.isPending || retryDelay > 0) return;
    const userTurn = lastUserTurn.current;
    const withoutTrailingUser = messages[messages.length - 1]?.id === userTurn.id ? messages.slice(0, -1) : messages;
    void sendTurn(userTurn, withoutTrailingUser);
  }

  function continueVirtually(offer: RealFare) {
    if (!saveFareDraft(offer)) {
      setError("This browser could not save the virtual reservation draft. Enable site storage and try again.");
      return;
    }
    const prompt = `I selected the fare shown for ${offer.airlineName} ${offer.flightNumber}, ${offer.origin} to ${offer.destination}, departing ${offer.departureAt.slice(0, 10)}. I am starting the site's virtual reservation. Please guide me through the next steps; I will enter traveller details on the booking page, not in chat.`;
    void sendTurn({ id: ++nextId.current, role: "user", content: prompt }, messages);
    setOpen(false);
    setExpanded(false);
    setLocation("/booking");
  }

  function clearConversation() {
    conversationVersion.current += 1;
    setMessages([]);
    setError("");
    setRetryDelay(0);
    setPrivacyError("");
    setExpandedStatusId(null);
    setDraft("");
    lastUserTurn.current = null;
    nextId.current += 1;
    inputRef.current?.focus();
  }

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-expanded={open}
          aria-controls="ask-avela-panel"
          aria-label="Open Ask Avela travel assistant"
          className="ask-avela-launcher no-print fixed bottom-5 right-5 z-[60] hidden items-center gap-2.5 rounded-full border border-cream/20 bg-teal-deep px-4 py-3 text-cream shadow-[0_12px_34px_-12px_rgba(12,54,57,.48)] transition-transform hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-apricot lg:flex sm:bottom-7 sm:right-7"
          data-testid="button-open-ask-avela"
        >
          <MessageCircle className="h-4 w-4" aria-hidden="true" />
          <span className="text-sm font-medium tracking-[0.01em]">Ask Avela</span>
        </button>
      )}

      {open && expanded && (
        <button
          type="button"
          aria-label="Close expanded Ask Avela"
          onClick={() => { setOpen(false); setExpanded(false); }}
          className="no-print fixed inset-0 z-[58] cursor-default bg-teal-ink/35 backdrop-blur-sm"
          data-testid="backdrop-expanded-ask-avela"
        />
      )}

      {open && (
        <section
          id="ask-avela-panel"
          role="dialog"
          aria-modal={expanded}
          aria-labelledby="ask-avela-title"
          className={`ask-avela-panel no-print fixed inset-x-0 bottom-0 z-[59] flex h-[100dvh] flex-col overflow-hidden border border-border bg-background shadow-[0_24px_80px_-24px_rgba(12,54,57,.34)] rounded-none sm:inset-x-auto sm:bottom-7 sm:right-7 sm:h-[min(820px,calc(100dvh-3.5rem))] sm:w-[min(640px,calc(100vw-2rem))] sm:rounded-[1.5rem] ${expanded ? "ask-avela-panel-expanded sm:rounded-[1.75rem]" : ""}`}
          data-testid="panel-ask-avela"
        >
          <header className="relative overflow-hidden bg-teal-deep px-5 pb-5 pt-5 text-cream">
            <div className="absolute -right-8 -top-12 h-36 w-36 rounded-full border border-cream/10" aria-hidden="true" />
            <div className="absolute -right-2 -top-5 h-24 w-24 rounded-full border border-apricot/30" aria-hidden="true" />
            <div className="relative flex items-start justify-between gap-4">
              <div>
                <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-cream/20 bg-cream/10 px-2.5 py-1 text-[0.68rem] uppercase tracking-[0.16em] text-cream/80">
                  <Sparkles className="h-3 w-3 text-apricot" aria-hidden="true" /> Avela travel guide
                </div>
                <h2 id="ask-avela-title" className="font-display text-[1.8rem] leading-none tracking-[-0.03em]">A little help<br />finding your way.</h2>
              </div>
              <div className="flex shrink-0 gap-1">
                {messages.length > 0 && (
                  <button type="button" onClick={clearConversation} aria-label="Clear conversation" title="Clear conversation" className="grid h-11 w-11 place-items-center rounded-full text-cream/75 transition-colors hover:bg-cream/10 hover:text-cream" data-testid="button-clear-conversation">
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setExpanded((value) => !value)}
                  aria-label={expanded ? "Restore chat size" : "Expand chat"}
                  title={expanded ? "Restore chat size" : "Expand chat"}
                  className="hidden h-11 w-11 place-items-center rounded-full text-cream/75 transition-colors hover:bg-cream/10 hover:text-cream sm:inline-flex"
                  data-testid="button-expand-ask-avela"
                >
                  {expanded ? <Minimize2 className="h-4 w-4" aria-hidden="true" /> : <Maximize2 className="h-4 w-4" aria-hidden="true" />}
                </button>
                <button type="button" onClick={() => { setOpen(false); setExpanded(false); }} aria-label="Close assistant" className="grid h-11 w-11 place-items-center rounded-full text-cream/75 transition-colors hover:bg-cream/10 hover:text-cream" data-testid="button-close-ask-avela">
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </header>

          <div ref={scrollArea} className="min-h-0 flex-1 overscroll-contain overflow-y-auto px-4 py-4 sm:px-5" aria-live="polite" aria-relevant="additions text" data-testid="conversation-messages">
            {messages.length === 0 ? (
              <div className="flex min-h-full flex-col">
                <div className="rounded-2xl border border-teal-deep/10 bg-card px-4 py-4 shadow-sm">
                  <div className="flex gap-3">
                    <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-apricot/15 text-teal-deep">
                      <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <p className="text-[0.9rem] leading-relaxed text-foreground/85">Welcome to Ask Avela. Where would you like to go?</p>
                  </div>
                </div>
                <div className="mt-5">
                  <p className="mb-2.5 text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">A place to start</p>
                  <button type="button" onClick={startSuggestion} className="group flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-3 text-left text-[0.85rem] leading-snug text-foreground/80 transition-colors hover:border-teal-deep/30 hover:bg-secondary" data-testid="button-suggested-prompt">
                    <span>{SUGGESTION}</span>
                    <ArrowUp className="h-4 w-4 shrink-0 rotate-45 text-teal-deep transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {messages.map((message) => (
                  <article key={message.id} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`} data-testid={`message-${message.role}-${message.id}`}>
                    <div className={`max-w-[88%] rounded-2xl px-3.5 py-3 ${message.role === "user" ? "rounded-br-md bg-teal-deep text-cream" : "rounded-bl-md border border-border bg-card text-foreground/85 shadow-sm"}`}>
                      {message.role === "assistant" && <div className="mb-1.5 text-[0.65rem] font-semibold uppercase tracking-[0.15em] text-teal-deep/65">Ask Avela</div>}
                      <p className="whitespace-pre-wrap text-[0.86rem] leading-relaxed">{message.content}</p>
                      {message.role === "user" && message.requestStatus !== undefined && (
                        <div className="mt-2.5">
                          <button
                            type="button"
                            aria-expanded={expandedStatusId === message.id}
                            aria-controls={`request-status-details-${message.id}`}
                            aria-label={message.requestStatus ? `Show HTTP status ${message.requestStatus.code}` : "Show request status; no HTTP response received"}
                            onClick={() => setExpandedStatusId((current) => current === message.id ? null : message.id)}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-cream/30 bg-cream/10 px-3 text-[0.7rem] font-medium text-cream transition-colors hover:bg-cream/20"
                            data-testid={`button-request-status-${message.id}`}
                          >
                            <span>{message.requestStatus ? `HTTP ${message.requestStatus.code}` : "No HTTP response"}</span>
                            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${expandedStatusId === message.id ? "rotate-180" : ""}`} aria-hidden="true" />
                          </button>
                          {expandedStatusId === message.id && (
                            <div id={`request-status-details-${message.id}`} className="mt-2 rounded-lg border border-cream/20 bg-cream/10 px-3 py-2 text-[0.7rem] leading-relaxed text-cream/90" data-testid={`request-status-details-${message.id}`}>
                              <div>POST /api/assistant/chat</div>
                              <div>{message.requestStatus ? `HTTP ${message.requestStatus.code} ${message.requestStatus.text}` : "The request did not receive an HTTP response."}</div>
                            </div>
                          )}
                        </div>
                      )}
                      {message.sources && <SourceChips sources={message.sources} />}
                      {message.fareOptions && message.fareOptions.length > 0 && (
                        <div className="mt-3 space-y-2.5" aria-label="Fare choices from the API">
                          {message.fareOptions.map((offer, index) => (
                            <div key={`${offer.airlineCode}-${offer.flightNumber}-${offer.departureAt}-${index}`} className="rounded-xl border border-teal-deep/15 bg-background p-3.5" data-testid={`card-assistant-fare-${index}`}>
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div>
                                  <p className="font-semibold text-sm">{offer.airlineName} <span className="font-mono text-muted-foreground">{offer.flightNumber}</span></p>
                                  <p className="mt-1 text-sm">{airportBy(offer.origin)?.city ?? offer.origin} → {airportBy(offer.destination)?.city ?? offer.destination}</p>
                                  <p className="mt-1 text-xs text-muted-foreground">
                                    Departs {fmtStamp(offer.departureAt)}{offer.returnAt ? ` · Returns ${fmtStamp(offer.returnAt)}` : ""} · {offer.transfers === 0 ? "Nonstop" : `${offer.transfers} stop${offer.transfers === 1 ? "" : "s"}`}
                                  </p>
                                </div>
                                <p className="font-display text-2xl whitespace-nowrap">{fmtCurrency(offer.price, offer.currency)}</p>
                              </div>
                              <div className="mt-3 flex flex-wrap items-center gap-3">
                                <button type="button" onClick={() => continueVirtually(offer)} className="rounded-full bg-teal-deep px-4 py-2 text-xs font-medium text-cream hover:brightness-110" data-testid={`button-assistant-continue-fare-${index}`}>
                                  Continue virtually
                                </button>
                                <a href={offer.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-xs text-teal-deep underline underline-offset-4" data-testid={`link-assistant-fare-provider-${index}`}>
                                  Check with airline provider <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                </a>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </article>
                ))}
                {mutation.isPending && (
                  <div className="flex justify-start" role="status" aria-label="Avela is thinking" data-testid="status-assistant-loading">
                    <div className="flex items-center gap-2.5 rounded-2xl rounded-bl-md border border-border bg-card px-3.5 py-3 text-sm text-muted-foreground">
                      <LoaderCircle className="h-4 w-4 animate-spin text-teal-deep" aria-hidden="true" />
                      <span>Finding a thoughtful answer…</span>
                      <span className="sr-only">Please wait.</span>
                    </div>
                  </div>
                )}
              </div>
            )}
            {error && (
              <div className="mt-4 rounded-xl border border-destructive/25 bg-destructive/5 p-3.5" role="alert" data-testid="status-assistant-error">
                <p className="text-sm leading-relaxed text-foreground/85">{error}</p>
                <button type="button" onClick={retry} disabled={mutation.isPending || retryDelay > 0} className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-teal-deep underline-offset-4 hover:underline disabled:opacity-50" data-testid="button-retry-assistant">
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> {retryDelay > 0 ? `Try again in ${formatRetryDelay(retryDelay)}` : "Try again"}
                </button>
              </div>
            )}
          </div>

          <div className="border-t border-border/80 bg-background px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:px-5">
            {privacyError && <p className="mb-2 text-xs leading-relaxed text-destructive" role="alert" data-testid="status-privacy-warning">{privacyError}</p>}
            <form onSubmit={submit}>
              <label htmlFor="ask-avela-input" className="sr-only">Your message to Ask Avela</label>
              <div className="flex items-end gap-2 rounded-2xl border border-input bg-card p-2 shadow-sm transition-colors focus-within:border-teal-deep/50 focus-within:ring-2 focus-within:ring-teal-deep/10">
                <textarea
                  id="ask-avela-input"
                  ref={inputRef}
                  rows={1}
                  maxLength={1200}
                  value={draft}
                  onChange={(event) => { setDraft(event.target.value); setPrivacyError(""); }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      event.currentTarget.form?.requestSubmit();
                    }
                  }}
                  placeholder="Ask about your next trip…"
                  className="max-h-28 min-h-11 flex-1 resize-y bg-transparent px-2 py-2 text-[0.88rem] leading-relaxed text-foreground outline-none placeholder:text-muted-foreground/80"
                  disabled={mutation.isPending}
                  data-testid="input-ask-avela"
                />
                <button type="submit" disabled={!draft.trim() || mutation.isPending || retryDelay > 0} aria-label="Send message" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-apricot text-teal-ink transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:translate-y-0" data-testid="button-send-message">
                  {mutation.isPending ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ArrowUp className="h-4 w-4" aria-hidden="true" />}
                </button>
              </div>
            </form>
          </div>
        </section>
      )}
    </>
  );
}
