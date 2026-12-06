import { useId, useRef, useState } from "react";
import { useLocation } from "wouter";
import { ArrowLeftRight, Minus, Plus, Search, AlertCircle } from "lucide-react";
import {
  AIRPORTS,
  CABINS,
  MAX_DAYS_AHEAD,
  addDays,
  daysBetween,
  serializeSearch,
  todayYmd,
  validateSearch,
  type Cabin,
  type SearchErrors,
  type SearchParams,
} from "@/lib/data";
import { withMode, type Mode } from "@/lib/travel";

const fieldCls =
  "w-full bg-transparent text-[1.05rem] font-medium text-foreground outline-none appearance-none cursor-pointer";

function Field({ label, error, id, children, className = "" }: { label: string; error?: string; id: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <div
        className={`relative rounded-2xl border bg-card px-4 pt-2.5 pb-2 transition-colors focus-within:border-teal-deep focus-within:ring-2 focus-within:ring-apricot/50 ${error ? "border-destructive" : "border-input/70"}`}
      >
        <label htmlFor={id} className="block text-[0.7rem] uppercase tracking-[0.16em] text-muted-foreground">
          {label}
        </label>
        {children}
      </div>
      {error && (
        <p id={`${id}-err`} className="mt-1.5 text-sm text-destructive flex gap-1.5 items-start">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  );
}

function Stepper({ label, value, min, max, onChange, hint }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void; hint: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <div>
        <div className="font-medium">{label}</div>
        <div className="text-xs text-muted-foreground">{hint}</div>
      </div>
      <div className="flex items-center gap-2" role="group" aria-label={label}>
        <button type="button" className="h-11 w-11 grid place-items-center rounded-full border border-input disabled:opacity-35 hover:bg-secondary" onClick={() => onChange(value - 1)} disabled={value <= min} aria-label={`Fewer ${label.toLowerCase()}`} data-testid={`button-minus-${label.toLowerCase()}`}>
          <Minus className="h-4 w-4" />
        </button>
        <output className="w-5 text-center font-mono" aria-live="polite" aria-label={`${value} ${label.toLowerCase()}`}>{value}</output>
        <button type="button" className="h-11 w-11 grid place-items-center rounded-full border border-input disabled:opacity-35 hover:bg-secondary" onClick={() => onChange(value + 1)} disabled={value >= max} aria-label={`More ${label.toLowerCase()}`} data-testid={`button-plus-${label.toLowerCase()}`}>
          <Plus className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export function SearchForm({ initial, compact = false, onSubmitted, mode = "real" }: { initial: SearchParams; compact?: boolean; onSubmitted?: () => void; mode?: Mode }) {
  const [p, setP] = useState<SearchParams>(initial);
  const [errors, setErrors] = useState<SearchErrors>({});
  const [showPax, setShowPax] = useState(false);
  const [, setLocation] = useLocation();
  const uid = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const today = todayYmd();
  const max = addDays(today, MAX_DAYS_AHEAD);

  const set = <K extends keyof SearchParams>(k: K, v: SearchParams[K]) => {
    setP((prev) => {
      const next = { ...prev, [k]: v };
      if (k === "depart" && next.trip === "return") {
        const shiftedReturn = addDays(prev.ret, daysBetween(prev.depart, v as string));
        next.ret = shiftedReturn > max ? max : shiftedReturn;
        if (next.ret < (v as string)) next.ret = v as string;
      }
      return next;
    });
    if (Object.keys(errors).length) setErrors({});
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateSearch(p);
    setErrors(errs);
    const first = Object.keys(errs)[0];
    if (first) {
      formRef.current?.querySelector<HTMLElement>(`#${CSS.escape(`${uid}-${first}`)}`)?.focus();
      return;
    }
    setLocation(`/flights?${withMode(serializeSearch(p), mode)}`);
    onSubmitted?.();
  };

  const errCount = Object.keys(errors).length;
  const id = (k: string) => `${uid}-${k}`;
  const describedBy = (k: keyof SearchErrors) => (errors[k] ? `${id(k)}-err` : undefined);

  return (
    <form ref={formRef} onSubmit={submit} noValidate aria-label="Search flights" className={compact ? "" : ""}>
      <div className="sr-only" aria-live="assertive">{errCount ? `${errCount} problem${errCount > 1 ? "s" : ""} with your search. Please review.` : ""}</div>
      <div className="flex flex-wrap items-center gap-2 mb-4" role="radiogroup" aria-label="Trip type">
        {(["return", "oneway"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={p.trip === t}
            onClick={() => set("trip", t)}
            data-testid={`radio-trip-${t}`}
            className={`min-h-11 px-4 py-1.5 rounded-full text-sm border transition-all ${p.trip === t ? "bg-teal-deep text-cream border-teal-deep" : "border-input hover:bg-secondary"}`}
          >
            {t === "return" ? "Return" : "One way"}
          </button>
        ))}
        <div className="ml-auto">
          <label htmlFor={id("cabin")} className="sr-only">Cabin</label>
          <select id={id("cabin")} value={p.cabin} onChange={(e) => set("cabin", e.target.value as Cabin)} className="min-h-11 rounded-full border border-input bg-card px-3 py-1.5 text-sm cursor-pointer" data-testid="select-cabin">
            {(Object.keys(CABINS) as Cabin[]).map((c) => (
              <option key={c} value={c}>{CABINS[c].label}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-[1fr_auto_1fr_1fr_1fr_1fr_auto] items-start">
        <Field label="From" id={id("from")} error={errors.from}>
          <select id={id("from")} className={fieldCls} value={p.from} onChange={(e) => set("from", e.target.value)} aria-invalid={!!errors.from} aria-describedby={describedBy("from")} data-testid="select-from">
            {AIRPORTS.map((a) => (
              <option key={a.code} value={a.code}>{a.city} ({a.code})</option>
            ))}
          </select>
        </Field>
        <button
          type="button"
          onClick={() => setP((x) => ({ ...x, from: x.to, to: x.from }))}
          className="justify-self-center lg:mt-3 h-11 w-11 grid place-items-center rounded-full border border-input bg-card hover:bg-apricot hover:border-apricot transition-colors hover:rotate-180 duration-300"
          aria-label="Swap origin and destination"
          data-testid="button-swap"
        >
          <ArrowLeftRight className="h-4 w-4" />
        </button>
        <Field label="To" id={id("to")} error={errors.to}>
          <select id={id("to")} className={fieldCls} value={p.to} onChange={(e) => set("to", e.target.value)} aria-invalid={!!errors.to} aria-describedby={describedBy("to")} data-testid="select-to">
            {AIRPORTS.map((a) => (
              <option key={a.code} value={a.code}>{a.city} ({a.code})</option>
            ))}
          </select>
        </Field>
        <Field label="Depart" id={id("depart")} error={errors.depart}>
          <input type="date" id={id("depart")} className={fieldCls} min={today} max={max} value={p.depart} onChange={(e) => set("depart", e.target.value)} aria-invalid={!!errors.depart} aria-describedby={describedBy("depart")} data-testid="input-depart" />
        </Field>
        {p.trip === "return" ? (
          <Field label="Return" id={id("ret")} error={errors.ret}>
            <input type="date" id={id("ret")} className={fieldCls} min={p.depart || today} max={max} value={p.ret} onChange={(e) => set("ret", e.target.value)} aria-invalid={!!errors.ret} aria-describedby={describedBy("ret")} data-testid="input-return" />
          </Field>
        ) : (
          <div className="rounded-2xl border border-dashed border-input/70 px-4 py-3 text-sm text-muted-foreground">
            One way.{" "}
            <button type="button" className="inline-flex min-h-11 items-center underline underline-offset-2 text-foreground" onClick={() => set("trip", "return")}>Add return</button>
          </div>
        )}
        <div className="relative">
          <Field label="Travellers" id={id("passengers")} error={errors.passengers}>
            <button
              type="button"
              id={id("passengers")}
              className={`${fieldCls} text-left`}
              aria-expanded={showPax}
              aria-controls={id("pax-panel")}
              onClick={() => setShowPax((s) => !s)}
              aria-describedby={describedBy("passengers")}
              data-testid="button-passengers"
            >
              {p.adults} adult{p.adults > 1 ? "s" : ""}
              {p.children ? `, ${p.children} child${p.children > 1 ? "ren" : ""}` : ""}
            </button>
          </Field>
          {showPax && (
            <div id={id("pax-panel")} className="absolute z-30 mt-2 w-72 right-0 lg:left-0 rounded-2xl border border-border bg-popover p-4 shadow-xl shadow-teal-deep/10 rise" style={{ animationDuration: ".25s" }}>
              <Stepper label="Adults" hint="Age 12 and over" value={p.adults} min={1} max={9 - p.children} onChange={(n) => set("adults", n)} />
              <Stepper label="Children" hint="Age 2 to 11" value={p.children} min={0} max={9 - p.adults} onChange={(n) => set("children", n)} />
              <p className="text-xs text-muted-foreground mt-2">Up to 9 travellers per booking.</p>
              <button type="button" className="mt-3 min-h-11 w-full rounded-full bg-secondary py-2 text-sm font-medium hover:bg-sand" onClick={() => setShowPax(false)}>Done</button>
            </div>
          )}
        </div>
        <button
          type="submit"
          className="group h-[62px] px-6 rounded-2xl bg-apricot text-teal-ink font-semibold flex items-center justify-center gap-2 hover:brightness-105 active:scale-[0.98] transition-all"
          data-testid="button-search"
        >
          <Search className="h-5 w-5 transition-transform group-hover:-rotate-12" aria-hidden="true" />
          Search
        </button>
      </div>
    </form>
  );
}
