# Mutation Baselines

Measured scores for the code the runner cannot afford to get wrong. A floor only
moves with a new measurement recorded here.

## TypeScript runner (Stryker, 2026-12-13)

- Tool: StrykerJS 10.1.1 (`@stryker-mutator/vitest-runner` 10.1.1, Vitest 5.1.2)
- Commit: `e227754`
- Command: `pnpm exec stryker run`
- Scope: `packages/test/src/expect/index.ts`, `expect/value.ts`, `runner.ts`,
  `registry.ts`
- Result: **57.38%** total, 67.97% covered — 413 killed, 3 timed out,
  196 survived, 113 no coverage, 0 errors out of 730 mutants.

| File          | total | covered | killed | timeout | survived | no coverage |
| ------------- | ----- | ------- | ------ | ------- | -------- | ----------- |
| All files     | 57.38 | 67.97   | 413    | 3       | 196      | 113         |
| `registry.ts` | 63.05 | 77.34   | 157    | 0       | 46       | 46          |
| `index.ts`    | 60.94 | 73.58   | 39     | 0       | 14       | 11          |
| `runner.ts`   | 58.77 | 67.00   | 134    | 0       | 66       | 28          |
| `value.ts`    | 46.74 | 55.13   | 83     | 3       | 70       | 28          |

`stryker.config.mjs` sets `thresholds: { high: 80, low: 67, break: 57 }`. The
break gate was proven by raising it to 99 for a scoped run: score 46.74, exit 1
("Final mutation score 46.74 under breaking threshold 99").

Remaining survivors are concentrated in `value.ts` (formatting branches and
`deepEqual` cases the corpus does not exercise). They are recorded, not hidden:
the floor is the measured baseline, not a target.

## Rust runner and IPC

- Tool: cargo-mutants 27.1.0
- Commit: `e227754`
- Command: `cargo mutants --gitignore true --file 'crates/turbosheet-ipc/src/**'
  --file crates/turbosheet-runner/src/classify.rs
  --file crates/turbosheet-runner/src/exit_code.rs
  --file crates/turbosheet-runner/src/config.rs
  --minimum-test-timeout 90 --jobs 4`
- Scope: all of `crates/turbosheet-ipc/src`, plus `classify.rs`, `exit_code.rs`
  and `config.rs` in `turbosheet-runner`.
- Result: **43.9%** — 54 caught, 69 missed, 12 unviable, 0 timeouts of 135
  mutants. Unviable mutants are excluded from the score, so the denominator is 123.

The floor is 43 in `.github/workflows/ci.yml`: the CI job runs the command above
and then `node scripts/check-mutation-score.mjs mutants.out/outcomes.json --floor 43`.
Exit codes 2 (surviving mutants) and 3 (timeouts) are expected and judged by the
score checker; anything at or above 4 (usage error, failing baseline) fails the
job directly.

Survivors cluster where the tests do not assert a value: `protocol.rs` frame
size comparisons and `encode_*`/`write_frame` success paths, `RunSummary`
accumulators in `result.rs`, and the `TestModifier::Fail` arm plus
`classification_error`/`finalize_result` comparisons in `classify.rs`. The
decoder's malformed-input paths, the new unit test included, are caught.

Timeouts are counted against the score, so a mutation that makes tests hang
lowers the number instead of being quietly dropped.

## Frame decoder fuzzing

- Tool: cargo-fuzz 0.13.2, libfuzzer target `fuzz/fuzz_targets/decode_frame.rs`
- Command: `cargo fuzz run decode_frame -- -runs=2000`
- Result: 2000 runs in 1 second, 148 coverage points, no crash; asserts nothing
  beyond "must not panic or allocate unboundedly".

The decoder's edge cases are pinned by `malformed_frames_are_rejected_without_panicking`
in `crates/turbosheet-ipc/src/protocol.rs` (empty, short header, oversize
declared length, truncated payload, trailing bytes).
