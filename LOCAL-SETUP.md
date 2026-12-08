# Local development

## Requirements

- Node.js 24 or newer
- pnpm
- A PostgreSQL database is not required by the current Avela API routes.

## Install

```sh
pnpm install
cp .env.example .env
```

Put your own provider credentials in `.env` if you want live AI and fare
results. The application does not load `.env` automatically; load it into each
terminal before starting a service. Do not commit `.env`; it is ignored by Git.

## Run on macOS or Linux

Open two terminals from the repository root.

Terminal 1 — API server:

```sh
set -a
source .env
set +a
PORT=8080 pnpm --filter @workspace/api-server run dev
```

Terminal 2 — website:

```sh
set -a
source .env
set +a
LOCAL_API_PROXY=1 PORT=18380 BASE_PATH=/ pnpm --filter @workspace/avela-airways run dev
```

Open <http://localhost:18380>.

## Run in Windows PowerShell

Open two PowerShell terminals from the repository root. Set any provider keys
you want to use in both terminals.

Terminal 1 — API server:

```powershell
$env:OPENROUTER_API_KEY = "your-key"
$env:TRAVELPAYOUTS_TOKEN = "your-token"
$env:PORT = "8080"
pnpm --filter @workspace/api-server run dev
```

Terminal 2 — website:

```powershell
$env:OPENROUTER_API_KEY = "your-key"
$env:TRAVELPAYOUTS_TOKEN = "your-token"
$env:LOCAL_API_PROXY = "1"
$env:PORT = "18380"
$env:BASE_PATH = "/"
pnpm --filter @workspace/avela-airways run dev
```

Open <http://localhost:18380>.

The API proxy is enabled only when `LOCAL_API_PROXY=1`. Live fare searches need
`TRAVELPAYOUTS_TOKEN`; Ask Avela needs `OPENROUTER_API_KEY`. The site can still
run without either key, but those connected features will report that setup is
missing.

## Verify

```sh
pnpm run typecheck
pnpm --filter @workspace/api-server test
PORT=18380 BASE_PATH=/ pnpm --filter @workspace/avela-airways run build
```
