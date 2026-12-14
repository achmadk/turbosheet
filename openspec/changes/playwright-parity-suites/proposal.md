# Playwright parity suites

## Why

Phase 1's exit criterion is that real open-source Playwright suites produce identical outcomes under TurboSheet after only a dependency seam change. Nothing in the repository measures that today. The meta corpus proves runner semantics with controlled fixtures; it cannot prove that `defineConfig`, projects, `webServer`, `test.extend` fixtures, retries and web-first assertions behave the way a real suite expects.

Without this measure, every Phase 1 claim ("config loading works", "projects work", "fixtures compose") is unbacked, which violates the second mission rule.

Two prerequisites are missing: `tsheet test` does not read `tsheet.config.ts` (row 5), and the checked-in native binding predates `locator.fill` and `expect(locator)`. Delivering three suites at once would measure those gaps three times. This change therefore stages one suite first and keeps the acceptance red until the prerequisites land; the remaining suites are later slices of the same capability.

## What Changes

- Add a parity harness that runs one pinned upstream suite twice: once with `@playwright/test`, once with TurboSheet's API, and compares per-test outcomes.
- Slice 1 pins `microsoft/playwright-examples` at `4eb82aedf58321da90332e5f7316b64d5914a6b1` (Playwright 1.45.0 per its lockfile) — plain `defineConfig`, `devices`, projects, `page.route`, `page.clock` and web-first assertions.
- Defer the other two suites (recorded in `DECISIONS.md` D16) to later slices: `sveltejs/kit` → `packages/kit/test/apps/basics` (`webServer`, SSR) and `withastro/astro` → `packages/astro/e2e` (`test.extend` factory).
- Change exactly one seam, the suite's `package.json`: point `@playwright/test` at a harness-built shim tarball installed with `npm install --no-package-lock`, so every test file and the lockfile stay byte-identical. The shim re-exports `@turbosheet/test` plus `defineConfig` and `devices`, and the harness verifies the tree against the pinned commit.
- Run both sides with `--project=chromium`, because only Chromium is implemented; record the exclusion in the compatibility doc instead of silently narrowing the config.
- Record evidence: both result JSONs, runner versions, commit SHAs and the machine-readable comparison under `evidence/parity/<suite>/<date>/`.
- Add a CI job for suite 1 on every PR; add a disabled nightly stub for the deferred suites.

## Capabilities

### New Capabilities

- `playwright-compatibility`: how a real Playwright suite is pinned, ported through one seam, executed, and compared against its Playwright run.

### Modified Capabilities

None.

## Acceptance

1. Suite 1 is pinned to a commit and fetched by that commit; the harness fails if upstream moves, or if any test or config file differs from the pinned copy other than the `package.json` seam.
2. Suite 1 runs to completion through `tsheet test` with only that seam changed.
3. The comparator reports per-test parity (name, outcome, retries) and fails on any difference that is not recorded as an upstream flake.
4. A test that cannot be ported is listed in `docs/playwright-compat.md` with its reason and fails the run; nothing is silently skipped.
5. Evidence for the latest run is committed, including Playwright and TurboSheet versions, commit SHAs, both raw result files and the diff (empty when parity holds).
6. Suite 1 runs in CI on every pull request; the deferred suites run on the nightly workflow once their slices land.
7. `cargo fmt`, `cargo clippy --workspace --all-targets --all-features -D warnings`, `cargo test --workspace`, `vp check`, `vp test`, `check-claims` and `generate-status --check` pass with the harness present.

Acceptance 2–4 stay red until `config-and-projects` lands and the native binding is rebuilt; until then the change records the failing diff and is not archived.

## Impact

- New `parity/` harness scripts, a shim package, `evidence/parity/` and a `docs/playwright-compat.md` compatibility record.
- New CI job; no change to the shipped runner or CLI behaviour.
- Depends on `config-and-projects` (config loading, projects, `--project`, `use`) and a rebuild of the native binding. `sharding-and-merge` is not needed for slice 1.
- The suite's external demo site and pinned checkout make the PR job network-dependent; the harness caches both and fails loudly rather than falling back.

## Out of scope

- Every Playwright feature. Only what suite 1 uses is required; anything else is listed as unsupported.
- The astro and sveltekit suites until their slices land, and Firefox/WebKit entirely while P3 is frozen.
- Running the upstream applications' backend services. Suites needing a database or container are excluded by D16.
- Claiming "Playwright compatible" in marketing before acceptance 3 passes with evidence.
