---
name: Trendra architecture decisions
description: Key decisions made building Trendra — auth, DB, API proxy approach
---

## JWT auth
- Token stored in `localStorage` as `trendra_token`
- `lib/api-client-react/src/custom-fetch.ts` reads the token and sets `Authorization: Bearer` header on every request
- Server verifies via `artifacts/api-server/src/middlewares/auth.ts` using `SESSION_SECRET` env

## Database
- Uses Replit's built-in PostgreSQL (DATABASE_URL already provisioned), NOT Supabase
- Supabase was requested but keys were never configured; Replit PG is equivalent

**Why:** No extra credentials needed, rollback support, integrates with Replit publish flow.

## CoinGecko proxy
- ALL CoinGecko calls go through the Express server at `/api/assets/*`
- Avoids CORS from browser; allows adding `COINGECKO_API_KEY` secret to raise rate limits later

## Intelligence scores
- Trend score and risk score computed from real CoinGecko market data (price momentum, volume ratio, volatility)
- No OpenAI/external AI needed for MVP scores

## Zustand
- Auth state managed by Zustand store in `artifacts/trendra/src/hooks/use-auth.ts`
- Must be installed as `zustand` in trendra's package.json devDependencies
