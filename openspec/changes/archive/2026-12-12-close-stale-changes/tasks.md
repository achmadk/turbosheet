# Tasks

## 1. `landing-page-realignment`

- [x] 1.1 Re-run `node scripts/check-claims.mjs` and confirm the landing page has no banned claim
- [x] 1.2 Archive the change to `openspec/changes/archive/2026-12-12-landing-page-realignment`

## 2. `fix-vp-check-typescript-errors`

- [x] 2.1 Run `vp test run` and confirm no regressions, then mark task 6.2 complete
- [x] 2.2 Archive the change to `openspec/changes/archive/2026-12-12-fix-vp-check-typescript-errors`

## 3. `add-full-locator-support`

- [x] 3.1 Delete the `frameLocator` requirement from the delta spec and record the deferral in the proposal
- [x] 3.2 Add the deferred `component-frame-locator` row to `ROADMAP.md`
- [x] 3.3 Archive the change to `openspec/changes/archive/2026-12-12-add-full-locator-support`

## 4. Final state

- [x] 4.1 Confirm `openspec list` shows only `ci-truth-baseline` and `extract-runner-protocol`
- [x] 4.2 Run `openspec validate --all` and `node scripts/check-claims.mjs`
