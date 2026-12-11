# Proposal

## Why

TurboSheet's defining promise is that it never reports a broken test as passing. Today it does: the worker pastes `fn.toString()` into a new function body, so a test that throws is reported `passed`, hooks never execute, and imports, closures, and shared hook state cannot exist. Phase 0 replaces that string-eval execution model with a real module-based spine, proves every outcome through a meta-test corpus, and makes the repository's claims verifiable.

## What Changes

- **Real module execution.** Workers import test files as ordinary ES modules. `test`, `describe`, hooks, and fixtures are live function objects, not serialized strings. No `isolated-vm`, no `fn.toString()`, no eval of user code.
- **Typed, fail-closed outcomes.** Introduce `passed`, `failed`, `timed out`, `skipped`, `fixme`, `expected failure`, `flaky`, and `interrupted`. Zero collected tests, collection errors, and parse errors are failures, never green. Skips are reported, not deleted.
- **Dedicated worker IPC.** Replace newline JSON-RPC over stdout with a dedicated framed channel. Worker stdout/stderr are captured per test. A crashed worker or browser produces an attributed failure and a fresh worker, never a hang.
- **A real `tsheet test` command.** Move orchestration out of the N-API module into a Rust `tsheet` binary that discovers files, plans, schedules, supervises workers, and reports. `@turbosheet/test` becomes the worker-side test API.
- **A 60-fixture meta-test corpus.** Every outcome, hook-ordering rule, modifier, timeout, retry, and reporter is covered by a fixture with a known expected outcome, run through the real CLI in CI. A deliberately failing test must fail every reporter.
- **A workspace with a testable core.** Split the single crate into `turbosheet-core` (pure Rust, no N-API), `turbosheet-cli` (the `tsheet` binary), and `turbosheet-napi` (bindings and the existing engine, temporarily). `cargo test` runs without Node symbols. Further engine extraction follows in Phase 2.
- **Build and release integrity.** `build.rs` no longer invokes `vp`/`npx` or needs the network. Toolchains are pinned. Add the missing LICENSE, CI on Linux/macOS/Windows x64 and arm64, `cargo fmt`, `clippy -D warnings`, `cargo test`, `vp check`, `cargo-deny`, and `cargo-audit`. Zero compiler warnings is an exit criterion.
- **Remove or quarantine what is not real.** Delete swarm, edge/WASM, and stealth from the testing product; remove the unused `geckodriver` dependency; remove default `--no-sandbox`; remove panics across the FFI boundary; replace fixed dialog sleeps and fixed engine polls with event-driven handling.
- **A claims ledger.** Every claim in README.md, PROGRESS.md, the landing page, and release notes links to a test or a published measurement. Remove the "3x faster / 50% less memory" claim until a reproducible benchmark exists.
- **Withdraw stale changes.** `turbosheet-complete-dominance`, `phase-0-quick-wins`, and `phase-1-test-runner-core` are moved to `openspec/withdrawn/` with a note. They are not archived as complete. This change supersedes their Phase 0/1 scope.

## Capabilities

### New Capabilities

- `test-outcomes`: the typed result model, fail-closed handling of zero tests and collection errors, retry/flaky classification, and reporter-visible status for every outcome.
- `real-module-execution`: real ES-module loading in workers, live test/hook/fixture functions, hook scope and ordering, and shared state between hooks and tests.
- `runner-protocol`: the dedicated framed worker channel, stdout/stderr capture, worker/browser crash attribution, and `tsheet test` exit-code contract.
- `meta-test-corpus`: the 60-fixture outcome corpus, the per-reporter verification matrix, and the CI gate that prevents a false green from landing.
- `build-integrity`: the pure-Rust core/CLI split, offline build, pinned toolchains, LICENSE, six-target CI, zero-warning policy, and removal/quarantine of non-compiling or out-of-scope code.
- `claims-ledger`: the evidence link for every self-claim, the README/PROGRESS/landing-page truthfulness rules, and the benchmark gate for performance statements.

### Modified Capabilities

None. The existing `readme` and `roadmap-section` specs fail `openspec validate` today (no `## Purpose` section; `readme` starts with `## ADDED Requirements`). They are repaired or retired as explicit `claims-ledger` tasks rather than extended with a delta against an invalid spec.

## Impact

- **Rust:** new `crates/turbosheet-core`, `crates/turbosheet-cli`, `crates/turbosheet-napi`; the existing `src/` engine moves into the N-API crate in slices. `src/test_runner/` is replaced, not patched. `src/runtime/worker-entry.ts` and `src/runtime/js-runtime.ts` are deleted.
- **TypeScript:** new `packages/test` (`@turbosheet/test`) worker runtime and public API. The existing `cli/tsheet.js` becomes a compatibility shim or is retired once the Rust binary is published.
- **CI:** new `.github/workflows/ci.yml` with the six-target build matrix, a Linux Chromium E2E job, the meta-test corpus, and the claims check.
- **Packaging:** `package.json` loses the unbacked performance description; the npm tarball includes the generated injected-script payload; `LICENSE` is added.
- **OpenSpec:** three active changes are withdrawn; `AUDIT.md` and `DECISIONS.md` become the evidence and decision record for Phase 0.
- **Out of scope for this change:** new browser features (frames, network interception, visual regression, video, coverage, mobile, AI/MCP), the full eight-crate workspace, and the complete Playwright-compatible fixture surface. Those land in later phases on top of this spine.

## Exit Verification

Recorded 2026-12-11 against the built CLI (`./target/debug/tsheet`).

| Command                                                                                                                                               | Result                                                                                                                    |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `./target/debug/tsheet test meta/fixtures/outcomes/failed-throw.tsheet.ts --reporter <r>` for list, line, dot, json, junit, html, github              | exit 1 for all seven; each reporter contains the failing test (`throws`, `"outcome": "failed"`, `<failure`, or `::error`) |
| `./target/debug/tsheet test meta/fixtures/outcomes/failed-throw.tsheet.ts --reporter json`                                                            | exit 1, `"outcome": "failed"`                                                                                             |
| `grep -R "buildRunPlanScript\|fn\.toString()\|isolated-vm" src packages/test crates/turbosheet-core crates/turbosheet-cli crates/turbosheet-napi/src` | no matches; the old string-evaluation path is unreachable                                                                 |
| `cargo test -p turbosheet-cli --test meta_corpus`                                                                                                     | passes: inventory, manifest comparison, false-green rejection, comparator diff, all seven reporters, bounded local corpus |
| `node scripts/check-claims.mjs`                                                                                                                       | `CLAIMS_OK (18 claims)`                                                                                                   |
| `node scripts/generate-status.mjs --check`                                                                                                            | `STATUS_OK`                                                                                                               |
| `CARGO_TARGET_DIR=/tmp/turbosheet-clean-target cargo build --offline`                                                                                 | exit 0                                                                                                                    |
| `CARGO_TARGET_DIR=/tmp/turbosheet-clean-target cargo test --offline`                                                                                  | exit 0; CLI 10, meta corpus 7 (+1 ignored browser), core unit 46 (+1 ignored), core contract 15, reporter contract 5      |
| `vp check`                                                                                                                                            | exit 0; 0 errors, 23 pre-existing warnings                                                                                |
| `vp test run`                                                                                                                                         | 163 passed, 7 skipped                                                                                                     |
| `cargo test -p turbosheet-napi --lib`                                                                                                                 | exit 0; 93 passed, 1 ignored                                                                                              |
| `cargo build -p turbosheet-napi --all-features --locked`                                                                                              | exit 0                                                                                                                    |
| `cargo clippy -p turbosheet-napi --all-targets --all-features -- -D warnings`                                                                         | exit 0                                                                                                                    |

The claim-to-evidence mapping is in [CLAIMS.md](../../../CLAIMS.md); generated corpus
coverage is in [STATUS.md](../../../STATUS.md).
