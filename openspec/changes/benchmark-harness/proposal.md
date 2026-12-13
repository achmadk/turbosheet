# Benchmark harness

## Why

Gate G5 says performance claims come from a pinned, repeatable run, and today
there is no run at all. `C-PERF-1` is a blanket refusal to compare, which is
honest but also the only thing keeping the migration story unproven: the claim
"same suite, same outcomes, less per step" needs a fourth clause — a measured
comparison against Playwright, Cypress, and Puppeteer.

`docs/migration-guide.md` already says "high-performance native engine", which
no evidence backs. Either the number exists or that word goes.

## What Changes

- Add a four-tool benchmark: one scenario corpus expressed for Playwright,
  Cypress, and Puppeteer, plus the same corpus migrated to TurboSheet.
- Record `B` (fixed startup), `b` (TurboSheet fixed startup), `p` and `t`
  (per-step cost) and derive the crossover `N* = (B - b) / (p - t)`.
- Pin competitor versions and one Chromium revision in `bench/versions.json`.
- Publish a generated `BENCHMARKS.md`: tier, tool, version, median, IQR, peak
  RSS, machine, date, commit, repetitions.
- Replace the blanket `C-PERF-1` with a scoped, dated claim only when the
  measured difference exceeds run-to-run spread.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `quality-gates`: adds the requirements a published performance number must
  satisfy — a pinned four-tool run, a crossover claim rather than a single
  ratio, browser-free results reported as a category difference, and a corpus
  that comes from the other frameworks rather than from us.

## Impact

- New `bench/` directory: `versions.json`, scenario sources per tool, and
  `run.mjs`.
- New generated `BENCHMARKS.md` plus a `CLAIMS.md` row that scopes `C-PERF-1`.
- New dev dependencies for `@playwright/test`, `cypress`, `puppeteer`.
- No runtime change and no CI gate on wall-clock time; the numbers are
  record-only, refreshed on a pinned machine.
- Depends on `migration-truth` (the codemod must produce the TurboSheet leg) and
  on `playwright-parity-suites` (otherwise the four columns measure different
  work).

## Acceptance

1. `bench/run.mjs` runs all four tools against the same scenario corpus on one
   machine, N repetitions each, and writes `BENCHMARKS.md` with median and IQR.
2. Every published row names tool version, Chromium revision, machine, date,
   commit, command, and repetition count.
3. The table states `N*` and per-step cost; no row claims a speedup for a suite
   below `N*`.
4. Browser-free scenarios appear under a separate heading and never as a ratio.
5. `C-PERF-1` becomes a scoped claim whose evidence is the recorded run, or the
   sentence in `docs/migration-guide.md` is removed.
