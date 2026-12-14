# Avela Airways

Avela Airways is a fictional airline and travel-planning demo centered on **Ask Avela**, an AI travel assistant. Ask Avela can look up validated, indicative fare results, compare options by price and stops, check destination weather, and answer factual questions about the site.

**Published website:** [Visit Avela Airways](https://design-principles-guide.replit.app)

> **Demo only:** Avela does not sell tickets or make real airline reservations. Fare results are indicative and can change; verify offers with the provider. Virtual reservations do not contact an airline or issue a ticket.

## What you can do

- **Ask Avela:** Get concise travel guidance. The server retrieves and validates fare and weather data before the assistant explains it; the assistant does not invent prices, availability, or forecasts.
- **Explore fares:** Search provider fare offers and compare available options.
- **Browse destinations:** Explore destination cards and weather information.
- **Save trips:** Sign in to keep trip summaries associated with your account.
- **Try a virtual reservation:** Walk through the demo flow; passenger details stay in the browser and are not sent to an airline.

## Technology

- React, Vite, and TypeScript
- Express API
- Supabase Data API and Auth
- OpenRouter for Ask Avela
- Travelpayouts/Aviasales for indicative fare data
- Open-Meteo for weather

## Set up the project

### Requirements

- Node.js 24 or newer
- pnpm

### Install and configure

```sh
pnpm install
cp .env.example .env
```

Add your own `OPENROUTER_API_KEY` and `TRAVELPAYOUTS_TOKEN` to `.env` if you want to use Ask Avela and live fare search. Keep `.env` private and never commit credentials.

For Supabase destinations, sign-in, and saved trips, configure `VITE_SUPABASE_URL` with your project’s base URL and `VITE_SUPABASE_PUBLISHABLE_KEY` in the web environment. Then follow the [Supabase setup guide](artifacts/avela-airways/supabase/SETUP.md) to apply the schema and configure Auth redirects.

### Run locally

Start the API and website in separate terminals from the repository root:

```sh
# Terminal 1 — API server
set -a
source .env
set +a
PORT=8080 pnpm --filter @workspace/api-server run dev
```

```sh
# Terminal 2 — website
set -a
source .env
set +a
LOCAL_API_PROXY=1 PORT=18380 BASE_PATH=/ pnpm --filter @workspace/avela-airways run dev
```

Open <http://localhost:18380>. For Windows commands and more local setup details, see [LOCAL-SETUP.md](LOCAL-SETUP.md).

## Verify

```sh
pnpm run typecheck
pnpm --filter @workspace/api-server test
```
