# Trendra

Trendra is a Market Intelligence Command Center — "Discover What The Market Hides" — letting users search cryptocurrencies, view real-time market data, generate intelligence reports, and manage watchlists.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080)
- `pnpm --filter @workspace/trendra run dev` — run the frontend (port 21689)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string (already provisioned)

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Frontend: React + Vite + Tailwind CSS + Zustand + Framer Motion + Recharts
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Auth: JWT (stored in localStorage as `trendra_token`)
- Market Data: CoinGecko public API (no key required)
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- OpenAPI spec: `lib/api-spec/openapi.yaml`
- DB schema: `lib/db/src/schema/` (users, watchlist, searchHistory)
- API routes: `artifacts/api-server/src/routes/` (auth, assets, intelligence, watchlist, searchHistory)
- Auth middleware: `artifacts/api-server/src/middlewares/auth.ts`
- Frontend pages: `artifacts/trendra/src/pages/` (Home, Asset, Dashboard, Radar)
- Frontend auth hook: `artifacts/trendra/src/hooks/use-auth.ts` (Zustand store)

## Architecture decisions

- JWT auth with localStorage: simple, no sessions needed, works with the API-first design
- CoinGecko proxy: all CoinGecko calls are server-side to avoid CORS + allow future API key injection
- Intelligence scores: computed from real market data (price momentum, volume, volatility) — no AI needed
- Replit PostgreSQL over Supabase: DATABASE_URL is already provisioned, no extra credentials needed
- All colors/theme in dark mode only: the app is exclusively a dark-mode experience

## Product

- **Homepage**: Intelligence Command Center with animated radar, live search, live trending feed
- **Asset pages** (`/asset/:id`): Real-time price, market cap, volume, chart, intelligence score
- **Dashboard** (`/dashboard`): Authenticated view with watchlist, search history, trending assets
- **Radar** (`/radar`): Market scanner showing top movers and trending assets

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- CoinGecko public API has rate limits (~50 req/min). The COINGECKO_API_KEY secret can be added to bypass limits.
- Chart endpoint: `/api/assets/{assetId}/chart/{days}` — days is a path segment, not a query param (avoids Orval Params collision)
- After any schema change in `lib/db/src/schema/`, run `pnpm --filter @workspace/db run push` to apply
- After any OpenAPI spec change, run `pnpm --filter @workspace/api-spec run codegen` before using new hooks

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
