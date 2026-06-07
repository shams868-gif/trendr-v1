---
name: Trendra codegen scope
description: What api-spec codegen does and does not regenerate, and why the frontend has baseline TS errors.
---

`pnpm --filter @workspace/api-spec run codegen` regenerates the OpenAPI-derived
artifacts: `lib/api-client-react/src/generated/api.schemas.ts` and the
`lib/api-zod` types/zod. It does **not** appear to regenerate the react-query
hooks file in `lib/api-client-react` in the same pass.

**Consequence:** the `@workspace/trendra` frontend has a standing set of
TypeScript errors that are NOT caused by feature work:
- `Property 'queryKey' is missing ...` on `useGet*` calls that pass a `query:
  { enabled / staleTime / retry }` options object (Navbar, Asset, HeroSearch,
  Dashboard, Radar, etc.).
- `Property 'error' does not exist on type 'ErrorType<ApiError>'` in
  `AuthModals.tsx`.

**Why it matters:** these predate task work and appear across files no feature
touches. Vite dev does not typecheck, so the app runs fine despite them. When
evaluating whether your change broke the build, ignore these and only treat
*new* errors in files you edited as yours.

**How to apply:** when `pnpm --filter @workspace/trendra run typecheck` fails,
diff the error set against this baseline before assuming a regression. A clean
task can still leave these ~11 errors behind; that is expected.
