# Tasks

## 1. Result shape on both sides

- [x] 1.1 Add `TestStep` and `TestAnnotation` to `crates/turbosheet-core/src/result.rs` and `steps`/`annotations` to `TestResult` with `#[serde(default)]`; verify with a core test that a populated result round-trips and a payload without the fields still decodes
- [x] 1.2 Mirror `TestStep`, `TestAnnotation`, and the new `TestResult` fields in `packages/test/src/protocol.ts`; verify `decodeFrame` accepts a result frame with and without the fields in `vp test`

## 2. Expect

- [x] 2.1 Implement value matchers (`toBe`, `toEqual`, `toContain`, `toThrow`, `toMatch`, `toBeTruthy`, `toBeFalsy`), `not`, and Playwright-shaped `Expected/Received` errors in `packages/test/src/expect/value.ts`; verify pass, mismatch, cyclic `toEqual`, and `toThrow`-not-thrown cases with unit tests
- [x] 2.2 Implement target detection and delegation to the native `expect` for page and locator targets in `packages/test/src/expect/index.ts`; verify with a fake target that delegation receives the negated flag and that unknown objects take the value path
- [x] 2.3 Export `expect` from `packages/test/src/index.ts`; verify the export test sees every documented matcher and no `test.step.skip`

## 3. Steps and test info

- [x] 3.1 Implement `test.step` with a reset-per-plan stack, nested order, durations, and rethrow-after-record in `packages/test/src/step.ts`; verify nested order, a thrown step failing the test, and a clean stack at plan start
- [x] 3.2 Implement `runWithInfo`/`test.info()` and normalize the `{ annotation }` option in `packages/test/src/registry.ts`; verify metadata inside a test, a throw outside one, and that a pushed annotation reaches the result
- [x] 3.3 Wire info, steps, and annotations through `executePlan` in `packages/test/src/runner.ts` and clear them in `finally`; verify a plan result carries the step tree and annotations and that the next plan starts empty

## 4. Reporters

- [x] 4.1 Emit `steps` and `annotations` in the JSON reporter; verify the reporter contract test on a result with steps, a result with an error in a step, and a result with neither field
- [x] 4.2 Render annotations and a nested step list with durations in the HTML reporter; verify the reporter contract test asserts the rendered text and error message

## 5. Real CLI and browser evidence

- [x] 5.1 Add meta fixtures for a passing `expect`, a failing `expect`, nested steps, and annotations, and update `meta/expected.json`; verify `cargo test -p turbosheet-cli --test meta_corpus` reports the new outcomes through every reporter
- [x] 5.2 Add a Chromium fixture that uses `expect(locator).toHaveText` and one that must fail at timeout; verify both outcomes in the existing browser job

## 6. Claims and documentation

- [x] 6.1 Add `CLAIMS.md` rows for `expect`, `test.step`, `test.info`, and annotations with test evidence; verify `node scripts/check-claims.mjs` prints `CLAIMS_OK`
- [x] 6.2 Document the new API and the difference between `@turbosheet/test`'s `expect` and the native `turbosheet` export in `docs/api-reference.md`; verify the documented import runs as written in the meta fixture

## 7. Integration verification

- [x] 7.1 Run `cargo fmt --all -- --check`, core and CLI clippy, `cargo test -p turbosheet-core`, `vp check`, `vp test`, `openspec validate --all`, `node scripts/check-claims.mjs`, and `node scripts/generate-status.mjs --check`; all pass

## Workflow follow-up

- Archive the change only after CI proves every acceptance criterion in `proposal.md`.
- Update the change status in `ROADMAP.md` after the archive.
