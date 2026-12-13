# Mutation and fuzz baseline

## Why

Two of the mission's verification gates do not exist yet. Gate G4 requires a mutation-score floor: today a test that asserts nothing still counts as coverage. The protocol decoder — the component that decides whether a worker frame is valid — has no fuzz target, so a hostile or truncated frame is only tested by whatever examples a human wrote.

Both gates are also cheap to start now: `turbosheet-ipc` and the pure runner modules have fast tests, and `decode_frame(&[u8])` is already a pure function.

## What Changes

- Add a `cargo-mutants` baseline for `turbosheet-ipc` plus the pure `turbosheet-runner` modules (`classify`, `exit_code`, `config`), recorded in `MUTATION.md` with tool version, date, commit and score.
- Enforce the recorded Rust floor in a CI job via a score checker script.
- Add a Stryker/Vitest baseline for the TypeScript assertion and runner code (`packages/test/src/expect/*`, `runner.ts`, `registry.ts`) with `thresholds.break` set to the measured score.
- Add a workspace-excluded `fuzz/` crate with a `decode_frame` libFuzzer target and a bounded CI smoke run.
- Record rerun commands so anyone can reproduce both scores.

## Capabilities

### New Capabilities

- `quality-gates`: the mutation-score floors and fuzz targets that must pass in CI, and the evidence file that records their measured baselines.

### Modified Capabilities

None.

## Impact

- New `fuzz/` crate (outside the workspace), `stryker.config.mjs`, `MUTATION.md`, `scripts/check-mutation-score.mjs`.
- New dev dependencies: `@stryker-mutator/core`, `@stryker-mutator/vitest-runner`.
- New CI jobs: `mutation` and `fuzz`. CI cost increases; the jobs run only on pull requests to the protected branches.
- No runtime behaviour change, no public API change.

## Acceptance

1. `cargo mutants` runs the recorded Rust scope and `MUTATION.md` records the measured score, tool version, date and commit.
2. The mutation CI job fails when the score drops below the recorded floor, proven by lowering the floor locally and observing a non-zero exit.
3. `pnpm exec stryker run` runs the recorded TypeScript scope and exits 0 at the baseline; lowering `thresholds.break` by one point above the score fails it.
4. `cargo fuzz run decode_frame` completes a bounded smoke run without a panic, and a unit test proves truncated, oversize and trailing-byte frames are rejected.
5. Existing checks stay green: `vp check`, workspace clippy, `cargo test --workspace`, `openspec validate --all`, `check-claims`, `generate-status --check`.
