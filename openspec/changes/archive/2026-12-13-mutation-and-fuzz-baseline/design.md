# Design

## Scopes

| Gate | Scope                                                    | Why this scope                                                                             |
| ---- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Rust | `turbosheet-ipc` (whole crate)                           | Codec, plan and result types are the contract every worker depends on, and tests are pure. |
| Rust | `classify`, `exit_code`, `config` in `turbosheet-runner` | Outcome classification decides pass/fail; a surviving mutant there is a false green.       |
| TS   | `packages/test/src/expect/*`, `runner.ts`, `registry.ts` | Assertions and hook/step execution are the TypeScript half of the same contract.           |
| Fuzz | `decode_frame`                                           | The only function that turns untrusted bytes into typed frames.                            |

Engine, network and reporter code stay out until `extract-engine-boundary` makes them
testable without Node; running mutants against the N-API crate would test the binding,
not the engine.

## Enforcement

**Rust.** `cargo-mutants` exits 0 only when every mutant is caught, which is not a
useful floor. The CI job therefore reads `mutants.out/outcomes.json` (written by
every run) and `scripts/check-mutation-score.mjs` computes
`caught / (caught + missed + timeout)` and fails below the floor in `MUTATION.md`.
`unviable` mutants are excluded: they do not compile, so they test nothing.
Timeouts count against the score, which keeps the floor conservative.

The mutants are restricted to `turbosheet-ipc` and the named `turbosheet-runner`
modules, so the CLI corpus test (`every_fixture_matches_the_expected_manifest`,
75 seconds) is never in the mutated packages' test run; it still runs in the
`check` job. `--minimum-test-timeout 90` absorbs the slow cases, and `--jobs 4`
keeps the runner's worker-spawning tests from thrashing into false timeouts.

**TypeScript.** Stryker has a built-in floor: `thresholds.break` exits 1 when the
score is below it. No custom script.

Floors start at the measured baseline, rounded down to the nearest integer, and
only move up with a recorded measurement. This makes the gate honest on day one
and a ratchet afterwards.

## Configuration shape

- `stryker.config.mjs` at the repo root: `testRunner: "vitest"` via
  `@stryker-mutator/vitest-runner`, `coverageAnalysis: "perTest"`,
  `ignoreStatic: true`, `reporters: ["clear-text", "json"]`,
  `jsonReporter.fileName: "reports/mutation/mutation.json"`, and the
  `mutate` globs above.
- `fuzz/Cargo.toml` sets `[workspace]` to keep the crate out of the root
  workspace, and depends on `turbosheet-ipc` by path so the target fuzzes the
  real codec.

## CI

Two jobs, both on pull requests and pushes to the protected branches:

- `mutation`: installs `cargo-mutants` and Stryker, runs both scopes, then the score
  checker. Reported per scope so a Rust regression is not hidden by a TS one.
- `fuzz`: installs `cargo-fuzz`, runs `decode_frame` with a fixed `-runs` budget and
  a short `-max_total_time`. The budget is a smoke test of the harness, not a
  coverage claim; a long-running nightly fuzz is a later change.

Both jobs are additive; the existing `check`, `corpus`, `browser`, `node-matrix`,
`audit` and six-target `build` jobs are unchanged.

## Risks

- **Runtime cost.** Mutants multiply the test run. The Rust scope is small and the
  TS scope is four files, but a slow CI is a real failure mode; `--jobs` and
  Stryker `concurrency` are set from the runner's CPU count.
- **Equivalent mutants.** Some mutants cannot be killed by behaviour (for example a
  changed error message no test asserts). They are recorded as part of the
  measured floor rather than argued away; the floor is the honest score at the
  recorded commit.
- **Tool drift.** Scores move between tool versions. `MUTATION.md` records the
  version, and a version bump is a decision with a fresh baseline.
