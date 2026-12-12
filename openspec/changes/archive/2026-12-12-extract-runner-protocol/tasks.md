# Tasks

## 1. Protocol crate

- [x] 1.1 Create `crates/turbosheet-protocol` with `outcome`, `result`, `plan`, and frame codec modules moved from `turbosheet-core`
- [x] 1.2 Run the moved unit tests and the codec round-trip tests inside the new crate

## 2. Runner crate

- [x] 2.1 Create `crates/turbosheet-runner` with discovery, config, classify, collection, exit code, shutdown, worker supervision, and scheduler
- [x] 2.2 Point the moved modules at `turbosheet_protocol` and keep `unwrap_used`/`expect_used` denied with test allowances

## 3. Core compatibility

- [x] 3.1 Keep `turbosheet-core` for reporters and re-export protocol and runner types so CLI, N-API, and tests are unchanged
- [x] 3.2 Record D12 in `DECISIONS.md` for reporters staying in `core`

## 4. Verification

- [x] 4.1 `cargo test -p turbosheet-protocol -p turbosheet-runner` passes without Node
- [x] 4.2 `cargo fmt --all -- --check`, workspace clippy `-D warnings`, and `cargo test --workspace` pass
- [x] 4.3 The meta corpus reports the same asserted results, and `openspec validate --all` plus `check-claims` stay green
