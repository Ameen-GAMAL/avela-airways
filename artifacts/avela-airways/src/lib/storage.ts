import { useCallback, useEffect, useState } from "react";
import type { Cabin, SearchParams, Selection } from "./data";
import type { RealFare } from "@workspace/api-client-react";

export type Passenger = { type: "adult" | "child"; title: string; first: string; last: string; dob: string };
export type Booking = {
  reference: string;
  createdAt: string;
  status: "confirmed" | "cancelled";
  source?: "demo" | "real-fare";
  cabin: Cabin;
  search: SearchParams;
  segments: Selection[];
  fareOffer?: RealFare;
  currency?: string;
  passengers: Passenger[];
  contact: { email: string; phone: string };
  total: number;
};
export type Draft = {
  search: SearchParams;
  segments: Selection[];
  source?: "demo" | "real-fare";
  fareOffer?: RealFare;
};

const KEY = "avela.bookings.v1";
const DRAFT = "avela.draft.v1";
const EVT = "avela-bookings";

function read(): { bookings: Booking[]; error?: string } {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { bookings: [] };
    const parsed = JSON.parse(raw);
    return { bookings: Array.isArray(parsed) ? parsed : [] };
  } catch {
    return { bookings: [], error: "We couldn't read saved trips on this device. Browser storage may be blocked or corrupted." };
  }
}

function write(next: Booking[]): { ok: true } | { ok: false; error: string } {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(EVT));
    return { ok: true };
  } catch (e) {
    const msg = e instanceof Error && e.name === "QuotaExceededError" ? "Your browser storage is full." : "Your browser blocked saving (private mode or storage disabled).";
    return { ok: false, error: msg };
  }
}

export function useBookings() {
  const [state, setState] = useState(read);
  useEffect(() => {
    const sync = () => setState(read());
    window.addEventListener(EVT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  const add = useCallback((b: Booking) => write([b, ...read().bookings]), []);
  const setStatus = useCallback(
    (ref: string, status: Booking["status"]) => write(read().bookings.map((b) => (b.reference === ref ? { ...b, status } : b))),
    [],
  );
  const remove = useCallback((ref: string) => write(read().bookings.filter((b) => b.reference !== ref)), []);
  const restore = useCallback((b: Booking) => write([b, ...read().bookings.filter((x) => x.reference !== b.reference)]), []);
  return { bookings: state.bookings, loadError: state.error, add, setStatus, remove, restore };
}

export function saveDraft(d: Draft) {
  try {
    sessionStorage.setItem(DRAFT, JSON.stringify(d));
    return true;
  } catch {
    return false;
  }
}

export function saveFareDraft(fareOffer: RealFare) {
  const depart = fareOffer.departureAt.slice(0, 10);
  const ret = fareOffer.returnAt?.slice(0, 10) ?? depart;
  return saveDraft({
    source: "real-fare",
    fareOffer,
    segments: [],
    search: {
      trip: fareOffer.returnAt ? "return" : "oneway",
      from: fareOffer.origin,
      to: fareOffer.destination,
      depart,
      ret,
      adults: 1,
      children: 0,
      cabin: "economy",
    },
  });
}
export function loadDraft(): Draft | null {
  try {
    const raw = sessionStorage.getItem(DRAFT);
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
}
export function clearDraft() {
  try {
    sessionStorage.removeItem(DRAFT);
  } catch {
    /* ignore */
  }
}

export function newReference() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}
