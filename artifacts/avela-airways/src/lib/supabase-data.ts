import { useQuery } from "@tanstack/react-query";
import type { Cabin, SearchParams, Selection } from "@/lib/data";
import type { RealFare } from "@workspace/api-client-react";
import { supabase, supabaseConfigured } from "@/lib/supabase";

export type DestinationRecord = {
  code: string;
  image: string | null;
  line: string;
  mood: string;
  season: string;
  sort_order: number;
};

export type AccountBookingRow = {
  reference: string;
  created_at: string;
  status: "confirmed" | "cancelled";
  source: "demo" | "real-fare";
  cabin: Cabin;
  search_params: SearchParams;
  segments: Selection[];
  fare_offer: RealFare | null;
  traveller_count: number;
  currency: string | null;
  total: number;
};

export type AccountBookingInput = {
  reference: string;
  createdAt: string;
  status: "confirmed" | "cancelled";
  source: "demo" | "real-fare";
  cabin: Cabin;
  search: SearchParams;
  segments: Selection[];
  fareOffer?: RealFare;
  travellerCount: number;
  currency?: string;
  total: number;
};

export const accountBookingsKey = (userId: string) => ["account-bookings", userId] as const;
export const accountDestinationFavoritesKey = (userId: string) => ["account-destination-favorites", userId] as const;

export function useDestinations() {
  return useQuery({
    queryKey: ["supabase-destinations"],
    enabled: supabaseConfigured,
    staleTime: 5 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: true,
    queryFn: async (): Promise<DestinationRecord[]> => {
      if (!supabase) throw new Error("Supabase is not configured.");
      const { data, error } = await supabase
        .from("destinations")
        .select("code,image,line,mood,season,sort_order")
        .order("sort_order", { ascending: true });
      if (error) throw error;
      return (data ?? []) as DestinationRecord[];
    },
  });
}

export function useAccountDestinationFavorites(userId: string | null) {
  return useQuery({
    queryKey: userId ? accountDestinationFavoritesKey(userId) : ["account-destination-favorites", "signed-out"],
    enabled: Boolean(userId && supabaseConfigured),
    staleTime: 30_000,
    retry: false,
    refetchOnWindowFocus: true,
    queryFn: () => {
      if (!userId) throw new Error("Sign in to load saved destinations.");
      return loadAccountDestinationFavorites(userId);
    },
  });
}

export async function loadAccountDestinationFavorites(userId: string): Promise<string[]> {
  if (!supabase) throw new Error("Supabase is not configured.");
  const { data, error } = await supabase
    .from("destination_favorites")
    .select("destination_code")
    .eq("user_id", userId);
  if (error) throw error;
  return (data ?? []).map((row) => row.destination_code);
}

export async function saveAccountDestinationFavorite(userId: string, destinationCode: string) {
  if (!supabase) throw new Error("Supabase is not configured.");
  const { error } = await supabase
    .from("destination_favorites")
    .upsert({ user_id: userId, destination_code: destinationCode }, { onConflict: "user_id,destination_code", ignoreDuplicates: true });
  if (error) throw error;
}

export async function deleteAccountDestinationFavorite(userId: string, destinationCode: string) {
  if (!supabase) throw new Error("Supabase is not configured.");
  const { error } = await supabase
    .from("destination_favorites")
    .delete()
    .eq("user_id", userId)
    .eq("destination_code", destinationCode);
  if (error) throw error;
}

export async function loadAccountBookings(userId: string): Promise<AccountBookingRow[]> {
  if (!supabase) throw new Error("Supabase is not configured.");
  const { data, error } = await supabase
    .from("bookings")
    .select("reference,created_at,status,source,cabin,search_params,segments,fare_offer,traveller_count,currency,total")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as AccountBookingRow[];
}

export async function saveAccountBooking(userId: string, booking: AccountBookingInput) {
  if (!supabase) throw new Error("Supabase is not configured.");
  const { error } = await supabase.from("bookings").upsert({
    user_id: userId,
    reference: booking.reference,
    created_at: booking.createdAt,
    status: booking.status,
    source: booking.source,
    cabin: booking.cabin,
    search_params: booking.search,
    segments: booking.segments,
    fare_offer: booking.fareOffer ?? null,
    traveller_count: booking.travellerCount,
    currency: booking.currency ?? null,
    total: booking.total,
  }, { onConflict: "user_id,reference" });
  if (error) throw error;
}

export async function setAccountBookingStatus(userId: string, reference: string, status: AccountBookingRow["status"]) {
  if (!supabase) throw new Error("Supabase is not configured.");
  const { error } = await supabase
    .from("bookings")
    .update({ status })
    .eq("user_id", userId)
    .eq("reference", reference);
  if (error) throw error;
}

export async function deleteAccountBooking(userId: string, reference: string) {
  if (!supabase) throw new Error("Supabase is not configured.");
  const { error } = await supabase
    .from("bookings")
    .delete()
    .eq("user_id", userId)
    .eq("reference", reference);
  if (error) throw error;
}
