---
name: Trendra opportunity engine
description: Design rules and rationale for the "Early Opportunity Detection" scoring in intelligence.ts.
---

The engine (`artifacts/api-server/src/routes/intelligence.ts`) scores assets to
surface opportunities BEFORE a move, not after. It is built ONLY on CoinGecko
markets data: price changes (1h/24h/7d/30d), volume/turnover, and ATH distance.
There is NO real social / on-chain / narrative data — those inputs exist as
null, zero-weighted placeholders and are disclosed in code + UI.

Scores: Opportunity, Early Discovery, Late Entry Risk (numeric + LOW/MEDIUM/
HIGH/EXTREME level at >=25/50/75), Conviction. Plus legacy trend/momentum/
volume/risk kept as transparency sub-signals.

**Key heuristic decisions (don't naively revert):**
- **ATH "room" is a sweet-spot band, NOT monotonic.** A coin pinned near its
  ATH is late (low room); a coin -90%+ below ATH already pumped AND crashed
  (dead chart) — it must NOT get max room. `room` peaks around ~55% below ATH
  and tapers sharply to ~0 at both extremes.
  **Why:** the original monotonic `100 - proximityToAth` ranked a -99.97% dead
  microcap as the #1 "early opportunity."
- **Stablecoins/pegs are excluded from the scan universe** via `isStablecoin`
  (symbol allowlist + structural fallback: price within ~$1±2% with tiny 7d/30d
  drift). **Why:** their calm-price + huge-volume profile otherwise tops Early
  Discovery, which is nonsense for a $1 peg.
- **Section gates in `buildScan` must enforce "before the move" intent:**
  - earlyOpportunities: also require `priceChange7d > -10 && priceChange30d >
    -25` so a bleeding chart can't pass as "calm/early."
  - accumulationCandidates: use `Math.abs(priceChange24h) < X` (both
    directions) + `priceChange30d > -20`, not a one-sided upside cap.
  - highConvictionSetups: cap `lateEntryRisk < 50` (the MEDIUM/HIGH boundary) so
    the section honestly matches its "Late Entry Risk still contained" UI copy.

**How to apply:** if asked to add real social/on-chain signals, raise the
zero-weight `NarrativeSignals` weights in `composeScore` — the math is already
wired to fold them in without restructuring. Keep section copy and numeric gates
in lockstep (e.g. a cap of `<50` maps to LOW/MEDIUM only).
