---
name: Orval Params type collision
description: How to avoid TS2308 when an operation has both path params AND query params
---

## The problem
When an OpenAPI operation has BOTH a path parameter AND a query parameter, Orval generates `<OperationIdPascal>Params` in two places:
1. `lib/api-zod/src/generated/api.ts` (as a Zod schema)
2. `lib/api-zod/src/generated/types/<operationId>.ts` (as a TypeScript interface)

`lib/api-zod/src/index.ts` does `export * from` both, causing TS2308 duplicate export error.

**Why:** Body schema collisions are documented in openapi.md; params collisions are not, but same root cause.

## The fix
Avoid having both path params AND query params on the same operation. Options:
1. Move the query param into the path: `/assets/{assetId}/chart/{days}` instead of `/assets/{assetId}/chart?days=7`
2. Move the path param out (restructure the endpoint)
3. Operations with ONLY path params or ONLY query params are safe — the collision only occurs with BOTH.
