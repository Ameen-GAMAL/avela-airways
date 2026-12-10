import { useCallback, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Cabin, SearchParams, Selection } from "./data";
import type { RealFare } from "@workspace/api-client-react";
import { useAuth } from "./auth-context";
import { supabaseConfigured } from "./supabase";
import {
  accountBookingsKey,
  deleteAccountBooking,
  loadAccountBookings,
  saveAccountBooking,
  setAccountBookingStatus,
  type AccountBookingRow,
} from "./supabase-data";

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
  travellerCount?: number;
  accountSynced?: boolean;
  accountOnly?: boolean;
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

function accountInput(booking: Booking) {
  return {
    ...booking,
    source: booking.source ?? "demo",
    travellerCount: booking.travellerCount ?? Math.max(1, booking.passengers.length),
  };
}

export function useBookings() {
  const [state, setState] = useState(read);
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const accountQuery = useQuery({
    queryKey: user ? accountBookingsKey(user.id) : ["account-bookings", "signed-out"],
    enabled: Boolean(user && supabaseConfigured),
    staleTime: 30_000,
    retry: false,
    refetchOnWindowFocus: true,
    queryFn: () => {
      if (!user) throw new Error("Sign in to load account trips.");
      return loadAccountBookings(user.id);
    },
  });
  useEffect(() => {
    const sync = () => setState(read());
    window.addEventListener(EVT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  const rows = accountQuery.data ?? [];
  const cloudByReference = new Map(rows.map((row) => [row.reference, row]));
  const localReferences = new Set(state.bookings.map((booking) => booking.reference));
  const bookings = [
    ...state.bookings.map((booking) => {
      const cloud = cloudByReference.get(booking.reference);
      return cloud
        ? { ...booking, ...bookingFromAccount(cloud), passengers: booking.passengers, contact: booking.contact, accountSynced: true, accountOnly: false }
        : booking;
    }),
    ...rows.filter((row) => !localReferences.has(row.reference)).map(bookingFromAccount),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const invalidateAccountBookings = useCallback(async () => {
    if (user) await queryClient.invalidateQueries({ queryKey: accountBookingsKey(user.id) });
  }, [queryClient, user]);

  const add = useCallback(async (booking: Booking) => {
    const localResult = write([booking, ...read().bookings.filter((x) => x.reference !== booking.reference)]);
    if (!localResult.ok) return localResult;
    if (!user) return { ok: true as const, accountSynced: false as const };
    try {
      await saveAccountBooking(user.id, accountInput(booking));
      const current = read().bookings;
      const marked = write(current.map((item) => item.reference === booking.reference ? { ...item, accountSynced: true } : item));
      await invalidateAccountBookings();
      return marked.ok
        ? { ok: true as const, accountSynced: true as const }
        : { ok: true as const, accountSynced: true as const, warning: "The account copy was saved, but this browser could not update its sync marker." };
    } catch (error) {
      return {
        ok: true as const,
        accountSynced: false as const,
        warning: error instanceof Error ? error.message : "The trip stayed on this device because account sync failed.",
      };
    }
  }, [invalidateAccountBookings, user]);

  const setStatus = useCallback(async (reference: string, status: Booking["status"]) => {
    const local = read().bookings.find((booking) => booking.reference === reference);
    const cloud = rows.find((booking) => booking.reference === reference);
    const synced = Boolean(local?.accountSynced || cloud);
    if (synced && !user) return { ok: false as const, error: "Sign in to update the account copy of this trip." };
    if (synced && user) {
      try {
        await setAccountBookingStatus(user.id, reference, status);
      } catch (error) {
        return { ok: false as const, error: error instanceof Error ? error.message : "The account trip could not be updated." };
      }
    }
    if (local) {
      const result = write(read().bookings.map((booking) => booking.reference === reference ? { ...booking, status } : booking));
      if (!result.ok) return { ok: false as const, error: synced ? `${result.error} The account copy was updated.` : result.error };
    }
    await invalidateAccountBookings();
    return { ok: true as const };
  }, [invalidateAccountBookings, rows, user]);

  const remove = useCallback(async (reference: string) => {
    const local = read().bookings.find((booking) => booking.reference === reference);
    const cloud = rows.find((booking) => booking.reference === reference);
    const synced = Boolean(local?.accountSynced || cloud);
    if (synced && !user) return { ok: false as const, error: "Sign in to remove the account copy of this trip." };
    if (synced && user) {
      try {
        await deleteAccountBooking(user.id, reference);
      } catch (error) {
        return { ok: false as const, error: error instanceof Error ? error.message : "The account trip could not be removed." };
      }
    }
    if (local) {
      const result = write(read().bookings.filter((booking) => booking.reference !== reference));
      if (!result.ok) return { ok: false as const, error: synced ? `${result.error} The account copy was removed.` : result.error };
    }
    await invalidateAccountBookings();
    return { ok: true as const };
  }, [invalidateAccountBookings, rows, user]);

  const restore = useCallback(async (booking: Booking) => {
    if (booking.accountSynced) {
      if (!user) return { ok: false as const, error: "Sign in to restore the account copy of this trip." };
      try {
        await saveAccountBooking(user.id, accountInput(booking));
      } catch (error) {
        return { ok: false as const, error: error instanceof Error ? error.message : "The account trip could not be restored." };
      }
    }
    if (!booking.accountOnly) {
      const localBooking = { ...booking };
      delete localBooking.accountOnly;
      const result = write([localBooking, ...read().bookings.filter((item) => item.reference !== booking.reference)]);
      if (!result.ok) return result;
    }
    await invalidateAccountBookings();
    return { ok: true as const };
  }, [invalidateAccountBookings, user]);

  return {
    bookings,
    loadError: state.error,
    cloudError: accountQuery.error instanceof Error ? accountQuery.error.message : null,
    cloudLoading: accountQuery.isLoading,
    add,
    setStatus,
    remove,
    restore,
  };
}

function bookingFromAccount(row: AccountBookingRow): Booking {
  return {
    reference: row.reference,
    createdAt: row.created_at,
    status: row.status,
    source: row.source,
    cabin: row.cabin,
    search: row.search_params,
    segments: row.segments ?? [],
    ...(row.fare_offer ? { fareOffer: row.fare_offer } : {}),
    ...(row.currency ? { currency: row.currency } : {}),
    passengers: [],
    contact: { email: "", phone: "" },
    total: Number(row.total),
    travellerCount: row.traveller_count,
    accountSynced: true,
    accountOnly: true,
  };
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
