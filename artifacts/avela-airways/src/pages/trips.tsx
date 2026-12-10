import { useState } from "react";
import { Link } from "wouter";
import { AlertTriangle, Luggage, Ticket, Trash2, XCircle } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { ToastAction } from "@/components/ui/toast";
import { useToast } from "@/hooks/use-toast";
import { usePageMeta } from "@/lib/meta";
import { useBookings, type Booking } from "@/lib/storage";
import { CABINS, airportBy, fmtDate, fmtMoney, img, todayYmd } from "@/lib/data";
import { fmtCurrency } from "@/lib/travel";
import { useAuth } from "@/lib/auth-context";

export function useCancelFlow() {
  const { setStatus, remove, restore } = useBookings();
  const { toast } = useToast();
  const [target, setTarget] = useState<{ b: Booking; mode: "cancel" | "delete" } | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    if (!target || busy) return;
    setBusy(true);
    const { b, mode } = target;
    const res = await (mode === "cancel" ? setStatus(b.reference, "cancelled") : remove(b.reference));
    setTarget(null);
    setBusy(false);
    if (!res.ok) {
      toast({ variant: "destructive", title: "Couldn't update this trip", description: res.error });
      return;
    }
    toast({
      title: mode === "cancel" ? `${b.source === "real-fare" ? "Virtual reservation" : "Booking"} ${b.reference} cancelled` : `Booking ${b.reference} removed`,
      description: mode === "cancel"
        ? b.source === "real-fare" ? "The virtual reservation is marked cancelled. The provider is not contacted." : "Tickets are now marked void."
        : b.accountSynced ? "The account summary was deleted. Any passenger details stored in this browser were also erased." : "Its details have been erased from this browser.",
      action: (
        <ToastAction
          altText="Undo"
          onClick={async () => {
            const result = mode === "cancel" ? await setStatus(b.reference, b.status) : await restore(b);
            toast({ title: result.ok ? "Restored. Nothing changed." : "Undo failed", description: result.ok ? undefined : result.error, variant: result.ok ? "default" : "destructive" });
          }}
          data-testid="button-undo"
        >
          Undo
        </ToastAction>
      ),
    });
  };

  const dialog = (
    <AlertDialog open={!!target} onOpenChange={(o) => !o && setTarget(null)}>
      <AlertDialogContent className="rounded-[1.5rem] bg-card">
        <AlertDialogHeader>
          <AlertDialogTitle className="font-display text-2xl">{target?.mode === "cancel" ? `Cancel ${target.b.source === "real-fare" ? "virtual reservation" : "booking"} ${target.b.reference}?` : `Remove ${target?.b.reference} from this device?`}</AlertDialogTitle>
          <AlertDialogDescription>
            {target?.mode === "cancel"
              ? target.b.source === "real-fare" ? "This marks the local virtual reservation cancelled; it does not contact the airline. You'll have a few seconds to undo." : "All boarding passes for every traveller will be marked void. You'll have a few seconds to undo."
              : target?.b.accountSynced
                ? "This permanently removes the account trip summary and erases any passenger details saved in this browser."
                : "This permanently erases the booking and its sample passenger details from this browser."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="rounded-full" data-testid="button-keep">Keep reservation</AlertDialogCancel>
          <AlertDialogAction onClick={run} disabled={busy} className="rounded-full bg-destructive text-destructive-foreground hover:bg-destructive/90" data-testid="button-confirm-cancel">
             {target?.mode === "cancel" ? "Yes, cancel" : "Yes, remove"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  return { ask: (b: Booking, mode: "cancel" | "delete") => setTarget({ b, mode }), dialog };
}

const destImg: Record<string, string> = { LIS: "lisbon.jpg", KIX: "kyoto.jpg", KEF: "reykjavik.jpg", RAK: "marrakech.jpg", CPT: "capetown.jpg" };

export default function Trips() {
  usePageMeta("My trips", "View, print and manage your saved Avela Airways trips.");
  const { bookings, loadError, cloudError, cloudLoading } = useBookings();
  const { user } = useAuth();
  const { ask, dialog } = useCancelFlow();
  const [tab, setTab] = useState<"upcoming" | "past" | "cancelled">("upcoming");
  const today = todayYmd();
  const lastDate = (b: Booking) => b.source === "real-fare" && b.fareOffer
    ? (b.fareOffer.returnAt ?? b.fareOffer.departureAt).slice(0, 10)
    : b.segments[b.segments.length - 1]?.flight.date ?? b.search.ret ?? b.search.depart;
  const groups = {
    upcoming: bookings.filter((b) => b.status === "confirmed" && lastDate(b) >= today),
    past: bookings.filter((b) => b.status === "confirmed" && lastDate(b) < today),
    cancelled: bookings.filter((b) => b.status === "cancelled"),
  };
  const list = groups[tab];

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 pt-12">
      {dialog}
      <header className="relative overflow-hidden rounded-[1.75rem] bg-teal-deep px-5 py-7 text-cream sm:px-8 sm:py-9">
        <div className="pointer-events-none absolute -right-10 -top-20 h-64 w-64 rounded-full border border-cream/10" aria-hidden="true" />
        <p className="relative text-xs uppercase tracking-[0.3em] text-apricot">My trips</p>
        <h1 className="relative font-display text-4xl sm:text-5xl md:text-6xl mt-2">Your saved trips</h1>
        <p className="relative text-cream/75 mt-3 max-w-2xl">
          {user
            ? "Trip summaries sync to your account. Passenger names, dates of birth, and booking contact details stay in the browser where you booked."
            : "Sign in to sync new trip summaries across devices. Passenger names, dates of birth, and booking contact details stay in this browser."}
          {" "}A virtual reservation is only a saved quote, never an airline booking or ticket.
        </p>
        {!user && <Link href="/auth?next=%2Ftrips" className="relative mt-5 inline-flex min-h-11 items-center rounded-full bg-apricot px-5 py-2.5 font-medium text-teal-ink" data-testid="link-trips-sign-in">Sign in to sync trips</Link>}
      </header>

      {loadError && (
        <div role="alert" className="mt-6 rounded-2xl border border-destructive bg-destructive/5 p-4 flex gap-3 text-sm">
          <AlertTriangle className="h-5 w-5 text-destructive shrink-0" /> {loadError}
        </div>
      )}
      {cloudLoading && <p className="mt-5 text-sm text-muted-foreground" role="status">Loading account trips…</p>}
      {cloudError && (
        <div role="alert" className="mt-5 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm" data-testid="status-account-trips-error">
          Account trips could not be loaded. Confirm the Avela SQL setup has been run in Supabase and the Data API is enabled.
        </div>
      )}

      <div role="tablist" aria-label="Trip filter" className="mt-8 inline-flex rounded-full bg-secondary p-1">
        {(["upcoming", "past", "cancelled"] as const).map((t) => (
         <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`min-h-11 px-4 py-2 rounded-full text-sm capitalize transition ${tab === t ? "bg-card shadow-sm font-medium" : "text-muted-foreground hover:text-foreground"}`} data-testid={`tab-${t}`}>
            {t} <span className="text-xs opacity-70">{groups[t].length}</span>
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <div className="mt-8 rounded-[2rem] border border-dashed border-input p-10 md:p-14 grid md:grid-cols-[1fr_16rem] gap-8 items-center bg-card/50">
          <div>
            <Luggage className="h-10 w-10 text-apricot" aria-hidden="true" />
            <h2 className="font-display text-3xl mt-4">{tab === "upcoming" ? "Your suitcase is waiting" : tab === "past" ? "No past journeys yet" : "Nothing cancelled"}</h2>
            <p className="text-muted-foreground mt-2 max-w-md">{tab === "upcoming" ? "Your next trip will appear here." : tab === "past" ? "Trips move here once their last flight has departed." : "Good news. Every plan you've made is still on."}</p>
            {tab === "upcoming" && <Link href="/flights" className="inline-block mt-6 rounded-full bg-teal-deep text-cream px-6 py-3" data-testid="link-empty-search">Find a flight</Link>}
          </div>
          {tab === "upcoming" && <img src={img("reykjavik.jpg")} alt="" className="hidden md:block rounded-2xl aspect-[3/4] object-cover rotate-2" />}
        </div>
      ) : (
        <ul className="mt-8 space-y-5">
          {list.map((b) => {
            const fareOffer = b.source === "real-fare" ? b.fareOffer : undefined;
            const first = b.segments[0]?.flight;
            const origin = fareOffer?.origin ?? first?.from ?? b.search.from;
            const dest = fareOffer?.destination ?? first?.to ?? b.search.to;
            const pic = destImg[dest];
            return (
               <li key={b.reference} className={`rounded-[1.75rem] border border-border bg-card overflow-hidden grid md:grid-cols-[14rem_1fr] shadow-sm shadow-teal-deep/5 rise ${b.status === "cancelled" ? "opacity-75" : ""}`} data-testid={`card-trip-${b.reference}`}>
                <div className="relative min-h-[140px] bg-teal-deep">
                  {pic ? <img src={img(pic)} alt="" className={`absolute inset-0 h-full w-full object-cover ${b.status === "cancelled" ? "grayscale" : ""}`} /> : <div className="absolute inset-0 grid place-items-center font-display text-6xl text-cream/90">{dest}</div>}
                </div>
                <div className="p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="font-mono text-sm text-muted-foreground">Ref {b.reference}</div>
                       {fareOffer && <p className="text-xs font-medium uppercase tracking-[0.18em] text-apricot mt-2" data-testid={`text-trip-type-${b.reference}`}>Virtual reservation · provider quote</p>}
                      <h2 className="font-display text-3xl mt-1">{airportBy(origin)?.city ?? origin} to {airportBy(dest)?.city ?? dest}</h2>
                      <p className="text-muted-foreground text-sm mt-1">
                         {fmtDate(fareOffer?.departureAt.slice(0, 10) ?? first?.date ?? b.search.depart)}{fareOffer?.returnAt ? ` to ${fmtDate(fareOffer.returnAt.slice(0, 10))}` : b.segments[1] ? ` to ${fmtDate(b.segments[1].flight.date)}` : ""} · {b.travellerCount ?? b.passengers.length} traveller{(b.travellerCount ?? b.passengers.length) === 1 ? "" : "s"} · {fareOffer ? "Economy" : CABINS[b.cabin].label}
                      </p>
                    </div>
                    <span className={`rounded-full px-3 py-1 text-xs font-medium ${b.status === "cancelled" ? "bg-destructive/10 text-destructive" : "bg-teal-deep/10 text-teal-deep"}`} data-testid={`status-${b.reference}`}>
                       {b.status === "cancelled" ? "Cancelled" : b.accountSynced ? "Synced to account" : fareOffer ? "Saved locally" : "Demo confirmed"}
                    </span>
                  </div>
                  <div className="mt-5 flex flex-wrap items-center gap-3">
                    <Link href={`/ticket/${b.reference}`} className="rounded-full bg-teal-deep text-cream px-5 py-2.5 text-sm font-medium flex items-center gap-2 hover:brightness-110" data-testid={`link-ticket-${b.reference}`}>
                       <Ticket className="h-4 w-4" /> {fareOffer ? "View reservation" : b.accountOnly ? "View trip summary" : b.status === "cancelled" ? "View void tickets" : "View tickets"}
                    </Link>
                     {b.accountSynced && !user ? (
                       <Link href="/auth?next=%2Ftrips" className="rounded-full border border-input px-5 py-2.5 text-sm hover:bg-secondary" data-testid={`link-trip-sign-in-${b.reference}`}>Sign in to manage</Link>
                     ) : b.status === "confirmed" ? (
                      <button onClick={() => ask(b, "cancel")} className="rounded-full border border-input px-5 py-2.5 text-sm flex items-center gap-2 hover:border-destructive hover:text-destructive" data-testid={`button-cancel-${b.reference}`}>
                        <XCircle className="h-4 w-4" /> {fareOffer ? "Cancel virtual reservation" : "Cancel booking"}
                      </button>
                    ) : (
                      <button onClick={() => ask(b, "delete")} className="rounded-full border border-input px-5 py-2.5 text-sm flex items-center gap-2 hover:border-destructive hover:text-destructive" data-testid={`button-delete-${b.reference}`}>
                       <Trash2 className="h-4 w-4" /> {b.accountSynced ? "Remove trip" : "Remove from device"}
                      </button>
                    )}
                    <span className="ml-auto text-right" data-testid={`text-trip-total-${b.reference}`}>
                       <span className="block font-display text-2xl">{b.currency ? fmtCurrency(b.total, b.currency) : fmtMoney(b.total)}</span>
                      {fareOffer && <span className="block text-xs text-muted-foreground">provider amount · indicative</span>}
                    </span>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
