import "./_group.css";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUp, Check, ExternalLink, Info, LoaderCircle, MessageCircle, RotateCcw, ShieldCheck, Sparkles, Trash2, X } from "lucide-react";

type AssistantMessageInput = { role: "user" | "assistant"; content: string };
type AssistantSource = { kind: "weather" | "flights"; label: string; url?: string; retrievedAt?: string };
function useSendAssistantMessage() {
  return {
    isPending: false,
    mutateAsync: async (_input: { data: { messages: AssistantMessageInput[] } }) => ({
      reply: "Madeira is known for dramatic coastal walks, subtropical gardens and mountain views. Spring and early autumn are popular for comfortable walking weather.",
      sources: [] as AssistantSource[],
    }),
  };
}

type ChatLine = {
  id: number;
  role: "user" | "assistant";
  content: string;
  sources?: AssistantSource[];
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

export function Current() {
  const [open, setOpen] = useState(true);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<ChatLine[]>([]);
  const [error, setError] = useState("");
  const [privacyError, setPrivacyError] = useState("");
  const mutation = useSendAssistantMessage();
  const nextId = useRef(0);
  const scrollArea = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const lastUserTurn = useRef<ChatLine | null>(null);
  const conversationVersion = useRef(0);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (open && scrollArea.current) scrollArea.current.scrollTop = scrollArea.current.scrollHeight;
  }, [messages, mutation.isPending, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  async function sendTurn(userLine: ChatLine, current: ChatLine[]) {
    setError("");
    setPrivacyError("");
    const version = conversationVersion.current;
    const turn = [...current, userLine];
    setMessages(turn);
    lastUserTurn.current = userLine;
    const apiMessages: AssistantMessageInput[] = turn
      .slice(-10)
      .map(({ role, content }) => ({ role, content }));
    try {
      const result = await mutation.mutateAsync({ data: { messages: apiMessages } });
      if (version !== conversationVersion.current) return;
      const mentionsFares = /\b(fare|fares|price|prices|cost|ticket price|flight deals?)\b/i.test(result.reply);
      const mentionsWeather = /\b(weather|forecast|temperature|rainfall|wind speed)\b/i.test(result.reply);
      const hasFlightSource = result.sources.some((source) => source.kind === "flights");
      const hasWeatherSource = result.sources.some((source) => source.kind === "weather");
      const unavailableTopics = [
        mentionsFares && !hasFlightSource ? "current fares" : "",
        mentionsWeather && !hasWeatherSource ? "current weather" : "",
      ].filter(Boolean);
      setMessages((existing) => [...existing, {
        id: ++nextId.current,
        role: "assistant",
        content: unavailableTopics.length
          ? `I can’t verify ${unavailableTopics.join(" or ")} with a live source right now, so I won’t present those details as fact. The relevant live-data tool isn’t available for this answer. I can still help with general trip planning.`
          : result.reply,
        sources: unavailableTopics.length ? [] : result.sources,
      }]);
    } catch {
      if (version !== conversationVersion.current) return;
      setError("We couldn’t reach the assistant just now. Your message is still here; try again when you’re ready.");
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || mutation.isPending) return;
    if (likelyPassengerData(content)) {
      setPrivacyError("Please remove personal contact details or booking references. Ask Avela never needs passenger information.");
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
    if (!lastUserTurn.current || mutation.isPending) return;
    const userTurn = lastUserTurn.current;
    const withoutTrailingUser = messages[messages.length - 1]?.id === userTurn.id ? messages.slice(0, -1) : messages;
    void sendTurn(userTurn, withoutTrailingUser);
  }

  function clearConversation() {
    conversationVersion.current += 1;
    setMessages([]);
    setError("");
    setPrivacyError("");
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
          className="no-print fixed bottom-5 right-5 z-[60] flex items-center gap-2.5 rounded-full border border-cream/20 bg-teal-deep px-4 py-3 text-cream shadow-[0_12px_34px_-12px_rgba(12,54,57,.48)] transition-transform hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-apricot sm:bottom-7 sm:right-7"
          data-testid="button-open-ask-avela"
        >
          <MessageCircle className="h-4 w-4" aria-hidden="true" />
          <span className="text-sm font-medium tracking-[0.01em]">Ask Avela</span>
        </button>
      )}

      {open && (
        <section
          id="ask-avela-panel"
          role="dialog"
          aria-modal="false"
          aria-labelledby="ask-avela-title"
          className="no-print fixed inset-x-0 bottom-0 z-[59] flex h-[min(710px,calc(100dvh-1rem))] flex-col overflow-hidden rounded-t-[1.5rem] border border-border bg-background shadow-[0_24px_80px_-24px_rgba(12,54,57,.34)] sm:inset-x-auto sm:bottom-24 sm:right-7 sm:h-[min(690px,calc(100dvh-8rem))] sm:w-[min(420px,calc(100vw-2rem))] sm:rounded-[1.5rem]"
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
                <p className="mt-2.5 max-w-[18rem] text-[0.82rem] leading-relaxed text-cream/75">Ask about destinations, travel details or where to begin.</p>
              </div>
              <div className="flex shrink-0 gap-1">
                {messages.length > 0 && (
                  <button type="button" onClick={clearConversation} aria-label="Clear conversation" title="Clear conversation" className="rounded-full p-2 text-cream/75 transition-colors hover:bg-cream/10 hover:text-cream" data-testid="button-clear-conversation">
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
                <button type="button" onClick={() => setOpen(false)} aria-label="Close assistant" className="rounded-full p-2 text-cream/75 transition-colors hover:bg-cream/10 hover:text-cream" data-testid="button-close-ask-avela">
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </header>

          <div ref={scrollArea} className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5" aria-live="polite" aria-relevant="additions text" data-testid="conversation-messages">
            {messages.length === 0 ? (
              <div className="flex min-h-full flex-col">
                <div className="rounded-2xl border border-teal-deep/10 bg-card px-4 py-4 shadow-sm">
                  <div className="flex gap-3">
                    <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-apricot/15 text-teal-deep">
                      <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <p className="text-[0.9rem] leading-relaxed text-foreground/85">Hello. I can help you explore the Avela demo and find useful travel information. What are you curious about?</p>
                  </div>
                </div>
                <div className="mt-5">
                  <p className="mb-2.5 text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">A place to start</p>
                  <button type="button" onClick={startSuggestion} className="group flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-3 text-left text-[0.85rem] leading-snug text-foreground/80 transition-colors hover:border-teal-deep/30 hover:bg-secondary" data-testid="button-suggested-prompt">
                    <span>{SUGGESTION}</span>
                    <ArrowUp className="h-4 w-4 shrink-0 rotate-45 text-teal-deep transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
                  </button>
                </div>
                <div className="mt-4 rounded-xl border border-dashed border-border bg-secondary/50 px-3.5 py-3" data-testid="status-fare-tools-unavailable">
                  <div className="flex items-start gap-2.5">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <div>
                      <p className="text-[0.78rem] font-semibold text-foreground/80">Live fares aren’t connected yet</p>
                      <p className="mt-0.5 text-[0.74rem] leading-relaxed text-muted-foreground">Fare and weather facts appear only when verified by an available tool. No live fare tool is configured right now.</p>
                      <button type="button" disabled className="mt-2 rounded-full border border-border bg-background px-2.5 py-1 text-[0.68rem] font-medium text-muted-foreground opacity-70" data-testid="button-fare-lookup-unavailable">
                        Fare lookup unavailable
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {messages.map((message) => (
                  <article key={message.id} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`} data-testid={`message-${message.role}-${message.id}`}>
                    <div className={`max-w-[88%] rounded-2xl px-3.5 py-3 ${message.role === "user" ? "rounded-br-md bg-teal-deep text-cream" : "rounded-bl-md border border-border bg-card text-foreground/85 shadow-sm"}`}>
                      {message.role === "assistant" && <div className="mb-1.5 text-[0.65rem] font-semibold uppercase tracking-[0.15em] text-teal-deep/65">Ask Avela</div>}
                      <p className="whitespace-pre-wrap text-[0.86rem] leading-relaxed">{message.content}</p>
                      {message.sources && <SourceChips sources={message.sources} />}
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
                <button type="button" onClick={retry} disabled={mutation.isPending} className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-teal-deep underline-offset-4 hover:underline disabled:opacity-50" data-testid="button-retry-assistant">
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Try again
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
                  className="max-h-28 min-h-10 flex-1 resize-y bg-transparent px-2 py-2 text-[0.88rem] leading-relaxed text-foreground outline-none placeholder:text-muted-foreground/80"
                  disabled={mutation.isPending}
                  data-testid="input-ask-avela"
                />
                <button type="submit" disabled={!draft.trim() || mutation.isPending} aria-label="Send message" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-apricot text-teal-ink transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:translate-y-0" data-testid="button-send-message">
                  {mutation.isPending ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ArrowUp className="h-4 w-4" aria-hidden="true" />}
                </button>
              </div>
            </form>
            <div className="mt-2.5 flex items-start gap-1.5 text-[0.67rem] leading-relaxed text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-deep/70" aria-hidden="true" />
              <p>AI replies use free models and can be mistaken. Don’t share passenger details. This chat stays in this component only; no booking is made.</p>
            </div>
            <p className="mt-1.5 pl-5 text-[0.65rem] leading-relaxed text-muted-foreground/85">Only tool-verified fare or weather facts are presented as current.</p>
          </div>
        </section>
      )}
    </>
  );
}
