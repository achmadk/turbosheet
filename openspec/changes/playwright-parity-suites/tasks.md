# Tasks

Slice 1 is `microsoft/playwright-examples` only. Section 0 is blocked by work
that lives in other changes; do not mark it done here.

## 0. Prerequisites

- [x] 0.1 Land `config-and-projects`: config discovery and TS loading, `defineConfig`, projects/`use`, and a `--project` filter on `tsheet test`
- [x] 0.2 Rebuild the native binding from current Rust and prove `locator.fill` and `expect(locator)` work against an existing corpus test
- [x] 0.3 Decide the Firefox/WebKit position: implement or record the chromium-only exclusion in `docs/playwright-compat.md`

## 1. Harness skeleton

- [x] 1.1 Add `parity/suites.json` pinning `microsoft/playwright-examples` at `4eb82aedf58321da90332e5f7316b64d5914a6b1`, project `chromium`, seam `package.json`, Playwright `1.45.0`
- [x] 1.2 Implement `parity/fetch.mjs`: shallow-fetch only that SHA, check out `FETCH_HEAD`, and fail when the SHA is unreachable or `HEAD` differs
- [x] 1.3 Implement `parity/verify.mjs`: compare `tests/**` and `playwright.config.ts` against the pinned git tree, fail naming the first differing file, and allow only `package.json` to differ
- [x] 1.4 Implement `parity/prepare.mjs`: `npm ci` with the original lockfile, `npm pack` the shim, rewrite the `@playwright/test` dependency, `npm install --no-package-lock`, then assert the lockfile is unchanged
- [x] 1.5 Add the shim package that exports `test`, `expect`, `describe` and hooks from `@turbosheet/test`, plus `defineConfig` and `devices` from `turbosheet`
- [x] 1.6 Implement `parity/run.mjs`: run Playwright 1.45.0 with `--project=chromium --reporter=json`, then `tsheet test` with the same project and JSON reporter, each with a timeout and raw output capture
- [x] 1.7 Implement `parity/compare.mjs`: normalize both JSON formats to one key per `(project, file, suite path, test title)` with outcome and retries
- [x] 1.8 Add comparator tests with checked-in fixtures: one passing pair, one differing outcome, one test missing on a side
- [x] 1.9 Add `parity/flakes.json` and prove an unlisted flake fails while a listed one with an evidence link passes

## 2. First suite evidence

- [ ] 2.1 Run the harness on the pinned SHA; commit `evidence/parity/playwright-examples/<date>/` with raw JSON, versions, commands and the diff
- [x] 2.2 Write `docs/playwright-compat.md` listing every unported test and missing API (`route.fetch`, `routeFromHAR`, `page.clock.*`, and whatever else the run names) plus the chromium-only exclusion
- [x] 2.3 Prove unported tests fail closed: force one skip and show `verify`/`compare` rejects it
- [ ] 2.4 Reach parity for every chromium test in suite 1; if engine work blocks it, commit the failing diff and leave the change unarchived
- [x] 2.5 Verify the working tree after the run, including `hars/fruits.har`

## 3. CI

- [x] 3.1 Add a pull-request job running the suite 1 harness on linux x64 with the pinned checkout cached
- [x] 3.2 Add a nightly workflow stub for the later suites, disabled until they exist

## 4. Later slices

- [ ] 4.1 astro e2e (`test.extend`): pin the commit, document the seam, add it to `suites.json`
- [ ] 4.2 sveltekit basics: pin the commit, add `webServer` support, add it to `suites.json`
- [ ] 4.3 Run both larger suites nightly and record evidence

## 5. Verification

- [x] 5.1 Run `cargo fmt`, `cargo clippy --workspace --all-targets --all-features -D warnings`, `cargo test --workspace`
- [x] 5.2 Run `vp check`, `vp test`, `node scripts/check-claims.mjs`, `node scripts/generate-status.mjs --check`, `openspec validate --all`
- [ ] 5.3 Update `docs/playwright-compat.md` from the latest evidence and set ROADMAP row 5a to `active`; archive only after the proposal's acceptance list passes
