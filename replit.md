# Avela Airways

A fictional airline website for comparing live fare offers, exploring destinations, and creating clearly labelled demo reservations.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Avela web data: Supabase Data API and Auth use `VITE_SUPABASE_URL` plus `VITE_SUPABASE_PUBLISHABLE_KEY`; never put a Supabase secret/service-role key in browser code.
- Drizzle connections, where used by server packages, prefer server-side `SUPABASE_DATABASE_URL` and otherwise use Replit's managed `DATABASE_URL`.

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/avela-airways` — Avela web app, pages, and Supabase client.
- `artifacts/avela-airways/supabase/setup.sql` — destination seed, booking table, and RLS policies; run it manually in Supabase SQL Editor.
- `artifacts/api-server` — API routes for fare search and assistant requests.
- `lib/db` — shared Drizzle setup for server-side database use.

## Architecture decisions

- Avela uses the Supabase Data API from the browser with a publishable key; bookings rely on RLS scoped to `auth.uid()`.
- Passenger names, dates of birth, and contact details remain in browser storage; only a trip summary syncs to a signed-in account.
- Live fares remain with Travelpayouts/Aviasales and weather remains with Open-Meteo.

## Product

- Search live provider fares or explore fictional Avela demo flights, save virtual trips, and manage account-linked trip summaries.

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

_Populate as you build — sharp edges, "always run X before Y" rules._

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
- See `artifacts/avela-airways/supabase/SETUP.md` for Supabase dashboard setup and auth redirect guidance.
