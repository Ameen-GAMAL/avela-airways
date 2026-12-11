-- Run this once in Supabase Dashboard → SQL Editor for the Avela project.
-- The app uses the Data API with the publishable key and relies on these RLS rules.

create table if not exists public.destinations (
  code text primary key check (char_length(code) = 3),
  image text,
  line text not null,
  mood text not null,
  season text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.destinations enable row level security;
grant select on public.destinations to anon, authenticated;

drop policy if exists "Destinations are readable by visitors" on public.destinations;
create policy "Destinations are readable by visitors"
  on public.destinations for select
  to anon, authenticated
  using (true);

insert into public.destinations (code, image, line, mood, season, sort_order)
values
  ('LIS', 'lisbon.jpg', 'Seven hills, one slow tram, and light that turns every street the colour of apricots.', 'Home port', 'Best Apr to Oct', 1),
  ('KIX', 'kyoto.jpg', 'Lantern-lit lanes, cedar baths and breakfasts that take an hour on purpose.', 'Quiet wonder', 'Best Mar to May, Nov', 2),
  ('KEF', 'reykjavik.jpg', 'Painted roofs under a sky that cannot decide between dawn and dusk.', 'Edge of the map', 'Best Jun to Sep', 3),
  ('RAK', 'marrakech.jpg', 'Tiled courtyards, orange trees and the hush behind a riad door.', 'Warm escape', 'Best Oct to Apr', 4),
  ('CPT', 'capetown.jpg', 'A mountain shaped like a table, two oceans and long golden evenings.', 'Big horizons', 'Best Nov to Mar', 5)
on conflict (code) do nothing;

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  reference text not null,
  created_at timestamptz not null default now(),
  status text not null check (status in ('confirmed', 'cancelled')),
  source text not null check (source in ('demo', 'real-fare')),
  cabin text not null check (cabin in ('economy', 'premium', 'business')),
  search_params jsonb not null,
  segments jsonb not null default '[]'::jsonb,
  fare_offer jsonb,
  traveller_count smallint not null check (traveller_count between 1 and 9),
  currency text,
  total numeric(12, 2) not null check (total >= 0),
  unique (user_id, reference)
);

alter table public.bookings enable row level security;
grant select, insert, update, delete on public.bookings to authenticated;

drop policy if exists "Users can read their own bookings" on public.bookings;
create policy "Users can read their own bookings"
  on public.bookings for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can create their own bookings" on public.bookings;
create policy "Users can create their own bookings"
  on public.bookings for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own bookings" on public.bookings;
create policy "Users can update their own bookings"
  on public.bookings for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own bookings" on public.bookings;
create policy "Users can delete their own bookings"
  on public.bookings for delete
  to authenticated
  using (auth.uid() = user_id);

create table if not exists public.destination_favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  destination_code text not null references public.destinations(code) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, destination_code)
);

alter table public.destination_favorites enable row level security;
grant select, insert, delete on public.destination_favorites to authenticated;

drop policy if exists "Users can read their own destination favorites" on public.destination_favorites;
create policy "Users can read their own destination favorites"
  on public.destination_favorites for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can create their own destination favorites" on public.destination_favorites;
create policy "Users can create their own destination favorites"
  on public.destination_favorites for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own destination favorites" on public.destination_favorites;
create policy "Users can delete their own destination favorites"
  on public.destination_favorites for delete
  to authenticated
  using (auth.uid() = user_id);

-- Passenger names, birth dates, email addresses and phone numbers are deliberately
-- excluded. They remain in the booking browser's local storage.
-- Supabase Auth separately stores the account email required for sign-in.
