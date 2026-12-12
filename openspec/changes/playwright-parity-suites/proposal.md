# Playwright parity suites

## Why

Phase 1's exit criterion is that real open-source Playwright suites produce identical outcomes under TurboSheet after only an import change. Nothing in the repository measures that today. The meta corpus proves runner semantics with controlled fixtures; it cannot prove that `defineConfig`, projects, `webServer`, `test.extend` fixtures, retries and web-first assertions behave the way a real suite expects.

Without this measure, every Phase 1 claim ("config loading works", "projects work", "fixtures compose") is unbacked, which violates the second mission rule.

## What Changes

- Add a parity harness that runs one pinned upstream suite twice: once with `@playwright/test`, once with `@turbosheet/test`, and compares per-test outcomes.
- Pin three suites, chosen so each exercises a different surface (recorded in `DECISIONS.md` D16):
  - `microsoft/playwright-examples` — plain `defineConfig`, `devices`, projects.
  - `sveltejs/kit` → `packages/kit/test/apps/basics` — `configure()` wrapper, projects, `webServer`, real SSR app.
  - `withastro/astro` → `packages/astro/e2e` — Playwright `test`/`expect` plus a custom `test.extend`-style fixture factory.
- Change exactly one seam per suite: its config file or its shared test-utils module. Test files stay byte-identical, and the harness verifies that by comparing against pinned upstream files.
- Record evidence: both result JSONs, runner versions, commit SHAs and the machine-readable comparison under `evidence/parity/<suite>/<date>/`.
- Add a CI job for the smallest suite on every PR; the larger suites run nightly or on demand.

## Capabilities

### New Capabilities

- `playwright-compatibility`: how a real Playwright suite is pinned, ported through one seam, executed, and compared against its Playwright run.

### Modified Capabilities

None.

## Acceptance

1. Each suite is pinned to a commit and fetched by that commit; the harness fails if upstream moves or a test file differs from the pinned copy.
2. Every suite runs to completion through `tsheet test` with only its documented seam changed.
3. The comparator reports per-test parity (name, outcome, retries) and fails on any difference that is not recorded as an upstream flake.
4. A test that cannot be ported is listed in `docs/playwright-compat.md` with its reason and fails the run; nothing is silently skipped.
5. Evidence for the latest run is committed, including Playwright and TurboSheet versions, commit SHAs, both raw result files and the diff (empty when parity holds).
6. The smallest suite runs in CI on every pull request; the other two run on the nightly workflow.
7. `cargo fmt`, `cargo clippy --workspace --all-targets --all-features -D warnings`, `cargo test --workspace`, `vp check`, `vp test`, `check-claims` and `generate-status --check` pass with the harness present.

## Impact

- New `parity/` harness scripts and a `docs/playwright-compat.md` compatibility record.
- New CI jobs; no change to the shipped runner or CLI behaviour.
- Depends on `config-and-projects` (config loading, projects, `webServer`) and `sharding-and-merge` only for the merge/report comparison; the first two suites can start before sharding lands.

## Out of scope

- Every Playwright feature. Only what the three pinned suites use is required; anything else is listed as unsupported.
- Running the upstream applications' backend services. Suites needing a database or container are excluded by D16.
- Claiming "Playwright compatible" in marketing before acceptance 3 passes with evidence.
