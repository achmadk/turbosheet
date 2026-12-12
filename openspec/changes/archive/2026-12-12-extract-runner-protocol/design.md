# Design

## Crate split

The current `turbosheet-core` modules depend on each other in one direction only,
so the split follows that direction instead of inventing new boundaries.

```
turbosheet-protocol   outcome, result, plan, frame codec
        ^
        |
turbosheet-runner     config, discovery, classify, collection, exit_code,
        ^             shutdown, worker supervisor, scheduler
        |
turbosheet-core       reporters + re-exports (compatibility shim)
        ^
        |
turbosheet-cli / turbosheet-napi
```

- `turbosheet-protocol` owns the wire contract: `Frame`, the CBOR codec, and
  the types that cross the wire (`Outcome`, `TestResult`, `ExecutionPlan`,
  definitions). It depends on serde/ciborium/thiserror only.
- `turbosheet-runner` owns everything that discovers, plans, schedules and
  supervises. It depends on `turbosheet-protocol`, `glob`, and `libc`/
  `windows-sys` for signal handling.
- `turbosheet-core` keeps the reporters (the only code that turns results into
  output) and re-exports both crates so existing call sites keep compiling.

## Temporary re-exports

`turbosheet-core` publishes module aliases (`pub mod result { pub use
turbosheet_protocol::result::*; }`) plus the same crate-root `pub use` list it
has today. `turbosheet-cli`, `turbosheet-napi`, and the integration tests import
`turbosheet_core::…` unchanged. When the CLI and reporters are split out in
later changes, the aliases are deleted and consumers point at the new crates.

## Reporters stay in `core` (D12)

Reporters consume `TestResult` and produce text; they have no engine, scheduler,
or Node dependency, and moving them again in the same change would double the
churn for no test-coverage gain. They move with the artifacts work, when the
trace/screenshot/video formats land next to them.

## Behaviour invariants

- Protocol version stays `1`; frame shapes are untouched.
- `TestResult`, `ExecutionPlan` and definition types are moved, not modified.
- No new public `tsheet` flag or output.
- `unwrap_used`/`expect_used` stay denied in both new crates, with the same
  test-module allowances used today.

## Risks

- Module-path churn can silently drop a re-export, so the meta corpus and the
  reporter contract tests run against the relocated types.
- `crates/turbosheet-runner/tests` will host the moved integration tests that
  need no Node; `worker_integration` stays where it can spawn the TS worker.
