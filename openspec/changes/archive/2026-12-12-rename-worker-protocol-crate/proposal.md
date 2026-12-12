# Rename the worker wire-protocol crate

## Why

`MISSION.md` reserves the name `turbosheet-protocol` for typed CDP, WebDriver BiDi and WebDriver classic clients. The crate created by `extract-runner-protocol` uses that name for the orchestrator–worker wire protocol. Two different things now share one name, so every future import, doc and reviewer question about "the protocol crate" is ambiguous.

The crate is one day old, has no external consumers, and is imported only by `turbosheet-runner` and `turbosheet-core`, so the rename is mechanical today and expensive later.

## What Changes

- Rename the package and directory `turbosheet-protocol` → `turbosheet-ipc`.
- Update the workspace `members`/`default-members`, the dependent manifests in `turbosheet-runner` and `turbosheet-core`, and every `turbosheet_protocol::` path.
- Keep the core compatibility aliases (`pub mod result { pub use turbosheet_ipc::result::* }` and friends) so `turbosheet-cli`, `turbosheet-napi` and all tests are untouched.
- Record **D13** in `DECISIONS.md`: `turbosheet-ipc` is the orchestrator–worker transport; `turbosheet-protocol` is reserved for generated browser protocols.
- Add the crate row to `ROADMAP.md`.

## Acceptance

1. `cargo metadata --no-deps` lists `turbosheet-ipc` and does **not** list `turbosheet-protocol`.
2. `cargo test --workspace` passes with the same results as before the rename (no test is added, removed or skipped).
3. Protocol version stays `1`; no wire frame, field or behaviour changes.
4. `cargo fmt --all -- --check` and `cargo clippy --workspace --all-targets --all-features -- -D warnings` pass.
5. `DECISIONS.md` contains D13 and `ROADMAP.md` indexes the change.

## Impact

- Workspace layout and import paths only. No public `tsheet` behaviour, no protocol change, no TypeScript change.
