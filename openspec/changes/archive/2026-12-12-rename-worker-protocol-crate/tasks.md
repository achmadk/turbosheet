# Tasks

## 1. Rename the crate

- [x] 1.1 `git mv crates/turbosheet-protocol crates/turbosheet-ipc` and rename the package to `turbosheet-ipc`
- [x] 1.2 Update workspace `members`/`default-members` and the `turbosheet-runner` and `turbosheet-core` path dependencies
- [x] 1.3 Rewrite `turbosheet_protocol::` to `turbosheet_ipc::` in runner sources and the core alias module, including doc comments

## 2. Record the decision

- [x] 2.1 Add D13 to `DECISIONS.md`: `turbosheet-ipc` owns the worker transport; `turbosheet-protocol` is reserved for generated browser protocols
- [x] 2.2 Mark the ROADMAP row active and update the two stale crate names in `openspec/specs/runner-protocol/spec.md`

## 3. Verify

- [x] 3.1 `cargo metadata --no-deps` lists `turbosheet-ipc` and not `turbosheet-protocol`
- [x] 3.2 `cargo fmt --all -- --check` and `cargo clippy --workspace --all-targets --all-features -- -D warnings` pass
- [x] 3.3 `cargo test --workspace` passes with the same results as before the rename
- [x] 3.4 `openspec validate --all` and `node scripts/check-claims.mjs` pass
