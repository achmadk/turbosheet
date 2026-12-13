# Tasks

## 1. Rust mutation baseline

- [x] 1.1 Run `cargo mutants` on `turbosheet-ipc` and the pure `turbosheet-runner` modules; record the measured score in `MUTATION.md` with tool version, date, commit and command
- [x] 1.2 Add `scripts/check-mutation-score.mjs` reading `mutants.out/outcomes.json` with a floor argument, excluding `unviable` mutants
- [x] 1.3 Prove the checker fails below the floor and passes at it

## 2. TypeScript mutation baseline

- [x] 2.1 Add `@stryker-mutator/core` and `@stryker-mutator/vitest-runner` dev dependencies and a `stryker.config.mjs` scoped to `expect/*`, `runner.ts`, `registry.ts`
- [x] 2.2 Run Stryker, record the score, and set `thresholds.break` to the measured floor
- [x] 2.3 Prove the gate fails when `break` is raised above the score

## 3. Fuzz target

- [x] 3.1 Add workspace-excluded `fuzz/` crate with the `decode_frame` libFuzzer target
- [x] 3.2 Add a unit test proving truncated, oversize and trailing-byte frames return errors
- [x] 3.3 Run a bounded `cargo fuzz run decode_frame` locally and record the result

## 4. CI

- [x] 4.1 Add `mutation` and `fuzz` jobs to `.github/workflows/ci.yml`
- [x] 4.2 Add CLAIMS rows for the mutation floors and fuzz target

## 5. Verification

- [x] 5.1 Run `vp check`, workspace clippy, `cargo test --workspace`, `openspec validate --all`, `check-claims`, `generate-status --check`
- [x] 5.2 Update ROADMAP row 9 and record the outcome
