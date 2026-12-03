import { useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { AlertCircle, ArrowLeft, Lock, PlaneTakeoff, Sparkles, UserRound } from "lucide-react";
import { FlightLine } from "@/components/flight-line";
import { usePageMeta } from "@/lib/meta";
import { clearDraft, loadDraft, newReference, useBookings, type Passenger } from "@/lib/storage";
import { CABINS, FARES, TAX_PER_PAX_SEGMENT, airportBy, fmtDate, fmtMoney, parseYmd, selectionTotal } from "@/lib/data";

const SAMPLE = [
  ["Ms", "Mara", "Okafor", "1988-04-17"],
  ["Mr", "Tomas", "Lindqvist", "1985-11-02"],
  ["Mx", "Rui", "Albuquerque", "1992-07-29"],
  ["Ms", "Noor", "Haddad", "1979-02-11"],
];
const SAMPLE_KIDS = [["Miss", "Ines", "Okafor"], ["Master", "Teo", "Lindqvist"], ["Miss", "Lua", "Haddad"]];

function ageOn(dob: string, on: string) {
  const b = parseYmd(dob), d = parseYmd(on);
  if (!b || !d) return -1;
  let a = d.getFullYear() - b.getFullYear();
  if (d.getMonth() < b.getMonth() || (d.getMonth() === b.getMonth() && d.getDate() < b.getDate())) a--;
  return a;
}

const inputCls = "mt-1 w-full rounded-xl border bg-card px-3.5 py-2.5 outline-none focus:border-teal-deep focus:ring-2 focus:ring-apricot/50 transition";

export default function Booking() {
  usePageMeta("Travellers and review", "Add traveller details and review your demo Avela Airways booking before confirming. No payment is taken.");
  const draft = useMemo(loadDraft, []);
  const [, setLocation] = useLocation();
  const { add } = useBookings();
  const [step, setStep] = useState<"pax" | "review">("pax");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [ack, setAck] = useState(false);
  const [ackErr, setAckErr] = useState(false);
  const [busy, setBusy] = useState(false);

  const s = draft?.search;
  const [pax, setPax] = useState<Passenger[]>(() =>
    s ? [...Array(s.adults).fill("adult"), ...Array(s.children).fill("child")].map((type) => ({ type, title: "", first: "", last: "", dob: "" })) : [],
  );
  const [contact, setContact] = useState({ email: "", phone: "" });

  if (!draft || !s || !draft.segments.length) {
    return (
      <div className="mx-auto max-w-xl px-4 py-24 text-center">
        <div className="mx-auto h-20 w-20 rounded-full bg-sand grid place-items-center"><PlaneTakeoff className="h-9 w-9 text-teal-deep" /></div>
        <h1 className="font-display text-4xl mt-6">No flights chosen yet</h1>
        <p className="text-muted-foreground mt-3">Your selection lives only for this browser tab. Pick a flight and we'll bring you right back here.</p>
        <Link href="/flights" className="inline-block mt-7 rounded-full bg-teal-deep text-cream px-6 py-3" data-testid="link-start-search">Search flights</Link>
      </div>
    );
  }

  const totals = draft.segments.map((seg) => selectionTotal(seg, s.cabin, s.adults, s.children));
  const grand = totals.reduce((a, t) => a + t.total, 0);
  const lastDate = draft.segments[draft.segments.length - 1].flight.date;

  const update = (i: number, k: keyof Passenger, v: string) => {
    setPax((prev) => prev.map((p, j) => (j === i ? { ...p, [k]: v } : p)));
    setErrors((e) => {
      const n = { ...e };
      delete n[`p${i}-${k}`];
      return n;
    });
  };

  const validate = () => {
    const e: Record<string, string> = {};
    const nameRe = /^[A-Za-zÀ-ÖØ-öø-ÿ' -]{1,40}$/;
    pax.forEach((p, i) => {
      if (!p.title) e[`p${i}-title`] = "Choose a title.";
      if (!nameRe.test(p.first.trim())) e[`p${i}-first`] = "Use letters only, as on the passport.";
      if (!nameRe.test(p.last.trim())) e[`p${i}-last`] = "Use letters only, as on the passport.";
      const age = ageOn(p.dob, s.depart);
      const ageEnd = ageOn(p.dob, lastDate);
      if (!parseYmd(p.dob)) e[`p${i}-dob`] = "Enter a date of birth.";
      else if (age < 0) e[`p${i}-dob`] = "Date of birth can't be after travel.";
      else if (p.type === "adult" && age < 12) e[`p${i}-dob`] = "Adults must be 12 or older on departure.";
      else if (p.type === "adult" && age > 110) e[`p${i}-dob`] = "Please check this date.";
      else if (p.type === "child" && (age < 2 || ageEnd > 11)) e[`p${i}-dob`] = "Children must be 2 to 11 for the whole trip.";
    });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email.trim())) e["c-email"] = "Enter an email like name@example.com.";
    if (!/^\+?[0-9 ()-]{7,20}$/.test(contact.phone.trim())) e["c-phone"] = "Enter a phone number with 7 or more digits.";
    return e;
  };

  const toReview = (ev: React.FormEvent) => {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    const first = Object.keys(e)[0];
    if (first) {
      document.getElementById(first)?.focus();
      return;
    }
    setStep("review");
    window.scrollTo({ top: 0 });
    requestAnimationFrame(() => document.getElementById("review-h")?.focus());
  };

  const fillSample = () => {
    let a = 0, c = 0;
    setPax((prev) =>
      prev.map((p) => {
        if (p.type === "adult") {
          const [title, first, last, dob] = SAMPLE[a++ % SAMPLE.length];
          return { ...p, title, first, last, dob };
        }
        const [title, first, last] = SAMPLE_KIDS[c++ % SAMPLE_KIDS.length];
        const d = parseYmd(s.depart)!;
        return { ...p, title, first, last, dob: `${d.getFullYear() - 7}-03-14` };
      }),
    );
    setContact({ email: "traveller@example.com", phone: "+351 912 000 417" });
    setErrors({});
  };

  const confirm = () => {
    if (!ack) {
      setAckErr(true);
      document.getElementById("ack")?.focus();
      return;
    }
    setBusy(true);
    setSaveError(null);
    const reference = newReference();
    const res = add({
      reference,
      createdAt: new Date().toISOString(),
      status: "confirmed",
      cabin: s.cabin,
      search: s,
      segments: draft.segments,
      passengers: pax.map((p) => ({ ...p, first: p.first.trim(), last: p.last.trim() })),
      contact: { email: contact.email.trim(), phone: contact.phone.trim() },
      total: Math.round(grand * 100) / 100,
    });
    setBusy(false);
    if (!res.ok) {
      setSaveError(res.error);
      return;
    }
    clearDraft();
    setLocation(`/ticket/${reference}?new=1`);
  };

  const err = (k: string) => errors[k] && (
    <p id={`${k}-err`} className="mt-1 text-sm text-destructive flex gap-1.5"><AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />{errors[k]}</p>
  );
  const a11y = (k: string) => ({ id: k, "aria-invalid": !!errors[k], "aria-describedby": errors[k] ? `${k}-err` : undefined, className: `${inputCls} ${errors[k] ? "border-destructive" : "border-input"}` });

  const summary = (
    <aside className="lg:sticky lg:top-24 rounded-[1.5rem] bg-teal-deep text-cream p-6 h-fit">
      <h2 className="font-display text-2xl">Your trip</h2>
      <div className="mt-4 space-y-4">
        {draft.segments.map((seg, i) => (
          <div key={i} className="text-sm border-b border-cream/15 pb-4">
            <div className="text-apricot text-xs uppercase tracking-[0.18em]">{i === 0 ? "Outbound" : "Return"}</div>
            <div className="mt-1 font-medium">{airportBy(seg.flight.from)?.city} to {airportBy(seg.flight.to)?.city}</div>
            <div className="text-cream/70">{fmtDate(seg.flight.date)} · {FARES[seg.fare].label} · {CABINS[s.cabin].label}</div>
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-baseline justify-between">
        <span className="text-cream/70 text-sm">Total, demo</span>
        <span className="font-display text-3xl">{fmtMoney(grand)}</span>
      </div>
      <p className="mt-4 text-xs text-cream/60 flex gap-2"><Lock className="h-3.5 w-3.5 shrink-0 mt-0.5" />No payment is requested or taken. This is a demonstration.</p>
    </aside>
  );

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 pt-10">
      <button onClick={() => (step === "review" ? setStep("pax") : history.back())} className="text-sm flex items-center gap-1.5 hover:text-apricot" data-testid="button-back">
        <ArrowLeft className="h-4 w-4" /> {step === "review" ? "Edit travellers" : "Back to flights"}
      </button>
      <ol className="mt-5 flex gap-2 text-sm" aria-label="Booking progress">
        <li className="px-3 py-1.5 rounded-full text-teal-deep">Flights chosen</li>
        <li aria-current={step === "pax" ? "step" : undefined} className={`px-3 py-1.5 rounded-full ${step === "pax" ? "bg-card border border-teal-deep font-medium" : "text-teal-deep"}`}>Travellers</li>
        <li aria-current={step === "review" ? "step" : undefined} className={`px-3 py-1.5 rounded-full ${step === "review" ? "bg-card border border-teal-deep font-medium" : "text-muted-foreground"}`}>Review</li>
      </ol>

      <div className="mt-6 grid lg:grid-cols-[1fr_22rem] gap-8 items-start">
        {step === "pax" ? (
          <form onSubmit={toReview} noValidate aria-labelledby="pax-h">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <h1 id="pax-h" className="font-display text-4xl">Who's travelling?</h1>
              <button type="button" onClick={fillSample} className="rounded-full border border-teal-deep px-4 py-2 text-sm flex items-center gap-2 hover:bg-teal-deep hover:text-cream transition-colors" data-testid="button-fill-sample">
                <Sparkles className="h-4 w-4" /> Fill sample details
              </button>
            </div>
            <div className="mt-4 rounded-2xl bg-apricot/15 border border-apricot/40 p-4 text-sm flex gap-3" role="note">
              <Lock className="h-4 w-4 text-teal-deep mt-0.5 shrink-0" />
              <p><strong>Privacy:</strong> please use sample details, not your real identity. Whatever you type is saved only in this browser's local storage, never sent to a server, and you can delete it from My trips.</p>
            </div>
            <div className="sr-only" aria-live="assertive">{Object.keys(errors).length ? `${Object.keys(errors).length} fields need attention.` : ""}</div>
            {pax.map((p, i) => (
              <fieldset key={i} className="mt-6 rounded-[1.5rem] border border-border bg-card p-5 sm:p-6">
                <legend className="px-2 -ml-2 font-display text-xl flex items-center gap-2">
                  <UserRound className="h-5 w-5 text-apricot" /> Traveller {i + 1} <span className="font-sans text-sm text-muted-foreground">{p.type === "adult" ? "Adult, 12+" : "Child, 2 to 11"}</span>
                </legend>
                <div className="grid sm:grid-cols-[8rem_1fr_1fr] gap-4">
                  <div>
                    <label htmlFor={`p${i}-title`} className="text-sm font-medium">Title</label>
                    <select {...a11y(`p${i}-title`)} value={p.title} onChange={(e) => update(i, "title", e.target.value)} data-testid={`select-title-${i}`}>
                      <option value="">Select</option>
                      {(p.type === "adult" ? ["Ms", "Mrs", "Mr", "Mx", "Dr"] : ["Miss", "Master", "Mx"]).map((t) => <option key={t}>{t}</option>)}
                    </select>
                    {err(`p${i}-title`)}
                  </div>
                  <div>
                    <label htmlFor={`p${i}-first`} className="text-sm font-medium">First name</label>
                    <input {...a11y(`p${i}-first`)} autoComplete="off" value={p.first} onChange={(e) => update(i, "first", e.target.value)} data-testid={`input-first-${i}`} />
                    {err(`p${i}-first`)}
                  </div>
                  <div>
                    <label htmlFor={`p${i}-last`} className="text-sm font-medium">Last name</label>
                    <input {...a11y(`p${i}-last`)} autoComplete="off" value={p.last} onChange={(e) => update(i, "last", e.target.value)} data-testid={`input-last-${i}`} />
                    {err(`p${i}-last`)}
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor={`p${i}-dob`} className="text-sm font-medium">Date of birth</label>
                    <input type="date" {...a11y(`p${i}-dob`)} value={p.dob} onChange={(e) => update(i, "dob", e.target.value)} data-testid={`input-dob-${i}`} />
                    {err(`p${i}-dob`)}
                  </div>
                </div>
              </fieldset>
            ))}
            <fieldset className="mt-6 rounded-[1.5rem] border border-border bg-card p-5 sm:p-6">
              <legend className="px-2 -ml-2 font-display text-xl">Contact for this trip</legend>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="c-email" className="text-sm font-medium">Email</label>
                  <input type="email" {...a11y("c-email")} value={contact.email} onChange={(e) => { setContact({ ...contact, email: e.target.value }); setErrors(({ ["c-email"]: _, ...r }) => r); }} data-testid="input-email" />
                  {err("c-email")}
                </div>
                <div>
                  <label htmlFor="c-phone" className="text-sm font-medium">Phone</label>
                  <input type="tel" {...a11y("c-phone")} value={contact.phone} onChange={(e) => { setContact({ ...contact, phone: e.target.value }); setErrors(({ ["c-phone"]: _, ...r }) => r); }} data-testid="input-phone" />
                  {err("c-phone")}
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-3">We won't contact anyone. Avela is fictional and has no mailbox.</p>
            </fieldset>
            <button type="submit" className="mt-8 w-full sm:w-auto rounded-full bg-apricot text-teal-ink font-semibold px-8 py-3.5 hover:brightness-105 active:scale-[0.98] transition" data-testid="button-to-review">Review booking</button>
          </form>
        ) : (
          <section aria-labelledby="review-h">
            <h1 id="review-h" tabIndex={-1} className="font-display text-4xl outline-none">Review before you confirm</h1>
            <p className="text-muted-foreground mt-2">Everything below is exactly what will appear on your tickets.</p>
            {draft.segments.map((seg, i) => (
              <div key={i} className="mt-6 rounded-[1.5rem] border border-border bg-card p-5 sm:p-6">
                <div className="flex justify-between text-sm mb-4">
                  <span className="font-medium text-teal-deep">{i === 0 ? "Outbound" : "Return"} · {fmtDate(seg.flight.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</span>
                  <span className="font-mono text-muted-foreground">{seg.flight.flightNos.join(" + ")}</span>
                </div>
                <FlightLine f={seg.flight} size="sm" />
              </div>
            ))}
            <div className="mt-6 rounded-[1.5rem] border border-border bg-card p-5 sm:p-6">
              <div className="flex justify-between items-center">
                <h2 className="font-display text-2xl">Travellers</h2>
                <button onClick={() => setStep("pax")} className="text-sm underline underline-offset-4" data-testid="button-edit-pax">Edit</button>
              </div>
              <ul className="mt-3 divide-y divide-border">
                {pax.map((p, i) => (
                  <li key={i} className="py-2.5 flex justify-between text-sm">
                    <span className="font-medium">{p.title} {p.first} {p.last}</span>
                    <span className="text-muted-foreground">{p.type === "adult" ? "Adult" : "Child"} · born {fmtDate(p.dob, { day: "numeric", month: "short", year: "numeric" })}</span>
                  </li>
                ))}
              </ul>
              <p className="text-sm text-muted-foreground mt-2">Contact: {contact.email} · {contact.phone}</p>
            </div>
            <div className="mt-6 rounded-[1.5rem] border border-border bg-card p-5 sm:p-6">
              <h2 className="font-display text-2xl">Price breakdown</h2>
              <table className="mt-3 w-full text-sm">
                <caption className="sr-only">Price breakdown per flight</caption>
                <tbody>
                  {draft.segments.map((seg, i) => {
                    const t = totals[i];
                    return [
                      <tr key={`${i}a`} className="border-t border-border"><th scope="row" className="text-left font-medium py-2.5" colSpan={2}>{i === 0 ? "Outbound" : "Return"}, {FARES[seg.fare].label} {CABINS[s.cabin].label}</th></tr>,
                      <tr key={`${i}b`}><td className="py-1 text-muted-foreground">{s.adults} adult x {fmtMoney(t.adult)}</td><td className="text-right">{fmtMoney(t.adult * s.adults)}</td></tr>,
                      s.children > 0 && <tr key={`${i}c`}><td className="py-1 text-muted-foreground">{s.children} child x {fmtMoney(t.child)}</td><td className="text-right">{fmtMoney(t.child * s.children)}</td></tr>,
                      <tr key={`${i}d`}><td className="py-1 text-muted-foreground">Taxes and charges, {s.adults + s.children} x {fmtMoney(TAX_PER_PAX_SEGMENT)}</td><td className="text-right">{fmtMoney(t.taxes)}</td></tr>,
                    ];
                  })}
                  <tr className="border-t-2 border-teal-deep"><th scope="row" className="text-left py-3 font-display text-xl">Total (demo, not charged)</th><td className="text-right font-display text-2xl" data-testid="text-total">{fmtMoney(grand)}</td></tr>
                </tbody>
              </table>
            </div>
            <div className="mt-6">
              <label className={`flex gap-3 items-start rounded-2xl border p-4 cursor-pointer ${ackErr && !ack ? "border-destructive" : "border-border"} bg-card`}>
                <input id="ack" type="checkbox" checked={ack} onChange={(e) => { setAck(e.target.checked); setAckErr(false); }} className="mt-1 h-4 w-4 accent-[hsl(186_64%_21%)]" aria-describedby={ackErr && !ack ? "ack-err" : undefined} data-testid="checkbox-ack" />
                <span className="text-sm">I understand Avela Airways is fictional: this creates a demo booking saved in my browser only. No seat is reserved and no money changes hands.</span>
              </label>
              {ackErr && !ack && <p id="ack-err" className="mt-1.5 text-sm text-destructive">Please tick to confirm you understand this is a demo.</p>}
            </div>
            {saveError && (
              <div role="alert" className="mt-5 rounded-2xl border border-destructive bg-destructive/5 p-4 text-sm flex gap-3">
                <AlertCircle className="h-5 w-5 text-destructive shrink-0" />
                <div>
                  <strong>Booking not saved.</strong> {saveError} Nothing was created. Allow site storage, then try again.
                  <button onClick={confirm} className="block mt-2 underline underline-offset-4 font-medium" data-testid="button-retry-save">Try again</button>
                </div>
              </div>
            )}
            <button onClick={confirm} disabled={busy} className="mt-6 w-full rounded-full bg-teal-deep text-cream font-semibold px-8 py-4 text-lg hover:brightness-110 active:scale-[0.99] transition disabled:opacity-60" data-testid="button-confirm">
              Confirm demo booking · {fmtMoney(grand)}
            </button>
          </section>
        )}
        {summary}
      </div>
    </div>
  );
}
