# Decisions

- **Phase 0 closed:** 2026-12-11
- **Closure commit:** `dde2069` (`dev`)
- **Audit:** [`AUDIT.md`](./AUDIT.md)
- **Archived plan:** [`openspec/changes/archive/2026-12-11-phase-0-honest-spine/`](./openspec/changes/archive/2026-12-11-phase-0-honest-spine/)
- **Mission:** [`MISSION.md`](./MISSION.md)

This file records decisions made during the audit review and the closure of Phase 0. D1-D10 are historical context: they explain why Phase 0 was redefined and why stale changes were withdrawn. The decisions after them govern current work.

## Approval record

All decisions below were approved by the maintainer on 2026-12-08 after reviewing `AUDIT.md`: first the audit findings and Option B scope, then execution of group 1. The "Approving context" column names that approval for each decision; the artifacts linked in the right-hand column are the ones the decision governs.

| Decision | Approving context                                                       | Affected artifacts                                                                                                                                                           |
| -------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1       | Maintainer approved Option B on 2026-12-08 after the audit review       | [`proposal.md`](./openspec/changes/archive/2026-12-11-phase-0-honest-spine/proposal.md), [`design.md`](./openspec/changes/archive/2026-12-11-phase-0-honest-spine/design.md) |
| D2       | Approved with the Phase 0 scope on 2026-12-08                           | [`test-outcomes/spec.md`](./openspec/changes/archive/2026-12-11-phase-0-honest-spine/specs/test-outcomes/spec.md)                                                            |
| D3       | Approved with the Phase 0 scope on 2026-12-08                           | [`real-module-execution/spec.md`](./openspec/changes/archive/2026-12-11-phase-0-honest-spine/specs/real-module-execution/spec.md)                                            |
| D4       | Approved with the Phase 0 scope on 2026-12-08                           | [`runner-protocol/spec.md`](./openspec/changes/archive/2026-12-11-phase-0-honest-spine/specs/runner-protocol/spec.md)                                                        |
| D5       | Approved with the Phase 0 scope on 2026-12-08                           | [`design.md`](./openspec/changes/archive/2026-12-11-phase-0-honest-spine/design.md), [`proposal.md`](./openspec/changes/archive/2026-12-11-phase-0-honest-spine/proposal.md) |
| D6       | Approved with the Phase 0 scope on 2026-12-08                           | [`build-integrity/spec.md`](./openspec/changes/archive/2026-12-11-phase-0-honest-spine/specs/build-integrity/spec.md)                                                        |
| D7       | Maintainer approved withdrawal of the three stale changes on 2026-12-08 | [`openspec/withdrawn/`](./openspec/withdrawn/), [`docs/roadmap.md`](./docs/roadmap.md)                                                                                       |
| D8       | Approved with the Phase 0 scope on 2026-12-08                           | [`claims-ledger/spec.md`](./openspec/changes/archive/2026-12-11-phase-0-honest-spine/specs/claims-ledger/spec.md)                                                            |
| D9       | Approved with the Phase 0 scope on 2026-12-08                           | [`build-integrity/spec.md`](./openspec/changes/archive/2026-12-11-phase-0-honest-spine/specs/build-integrity/spec.md), [`docs/roadmap.md`](./docs/roadmap.md)                |
| D10      | Approved with the Phase 0 scope on 2026-12-08                           | [`AUDIT.md`](./AUDIT.md) §7, [`tasks.md`](./openspec/changes/archive/2026-12-11-phase-0-honest-spine/tasks.md)                                                               |

## D1. Phase 0 is the "honest spine" (Option B)

**Decision:** Pull the minimal real runner into Phase 0. Phase 0 must prove real module execution, live test and hook functions, a framed worker protocol, typed outcomes, a real `tsheet test` command, a 60-fixture corpus, and CI.

**Why:** Phase 0 cannot claim that a broken test is reported as failed while the runner only evaluates serialized strings. Patching the string runner would leave imports, closures, and shared hook state impossible, and would preserve the exact code path that produces the false green. The runner is part of the minimum trustworthy product, not a later feature.

**Rejected alternatives:**

- Strict Phase 0 with no runner: honest, but it cannot satisfy the exit criteria and delays the work that de-risks everything else.
- Repair the string runner: throwaway work; it can never support real modules or closures.
- Keep both paths behind a flag: a reachable false-green path violates the first product rule.

## D2. Outcome model

**Decision:** Use `passed | failed | timedOut | skipped | fixme | expectedFailure | flaky | interrupted`. Fail closed on unknown statuses, zero collected tests, parse errors, and collection errors. Report skipped and fixme tests; do not delete them. A retry that eventually passes is `flaky`, not `passed`.

**Why:** The current four-value `TestStatus` cannot express the outcomes the product claims, and the planner deletes skips. `flaky` and `expectedFailure` are the difference between an honest report and a misleading one.

**Rejected alternatives:**

- Keep `TestStatus` and add flags: ambiguous and easy to render incorrectly.
- Copy Playwright's status strings verbatim: does not cover expected failure or interruption cleanly.
- Treat flaky as passed on the final attempt: hides a real signal.

## D3. Real module execution

**Decision:** Workers import test files as ES modules. `test`, `describe`, hooks, and fixtures capture the original function objects and the worker invokes them directly. No `fn.toString()`, `eval`, `new Function`, or `isolated-vm`.

**Why:** This is the root cause of the false green and the reason hooks, imports, closures, and shared state cannot work. There is no safe way to reconstruct a closure from source text.

**Rejected alternatives:**

- `isolated-vm`: maintenance burden, native toolchain, and the current false-green source.
- SWC transform to source text: still reconstructs functions and loses closures.
- An oxc loader now: useful later, but it does not remove the need for real module execution.

## D4. Dedicated framed IPC

**Decision:** Replace newline JSON-RPC over stdout with a dedicated loopback TCP channel on `127.0.0.1:0`, authenticated by a one-run token, carrying length-prefixed binary frames. Capture user stdout/stderr as attributed log frames. Make startup, response, and test timeouts configurable. Attribute worker and browser crashes to the in-flight test.

**Why:** Sharing stdout with user logs corrupts control messages; recreating `BufReader` per read discards buffered bytes; hardcoded 10s/60s timeouts cause hangs and misattribution. A loopback socket needs no path, permissions, or platform-specific descriptor passing, so one codec works on Linux, macOS, and Windows.

**Alternatives:** framed stdin/stdout (still shares child output), inherited file descriptor (clean but platform-specific), Unix domain socket / named pipe (portable only with two implementations), loopback TCP with a token (chosen).

## D5. Orchestration moves out of N-API

**Decision:** The Rust `tsheet` binary owns discovery, planning, scheduling, worker supervision, reporters, and exit codes. `@turbosheet/test` is the worker-side API. The N-API crate exposes browser automation, not test orchestration.

**Why:** The current `run_tests` N-API function spawns workers that load the same N-API module. This is circular, untestable without Node, and prevents `cargo test` from exercising the runner. Orchestration is not a browser operation.

## D6. First workspace split is three crates

**Decision:** Create `turbosheet-core` (no N-API), `turbosheet-cli` (the `tsheet` binary), and `turbosheet-napi` (existing engine + bindings). Set `default-members` to core and CLI. Extract the engine into its own crate in Phase 2.

**Why:** A pure-Rust core makes runner tests runnable with `cargo test` and removes Node symbols from the contract. A full eight-crate split before the spine exists is a large refactor with little Phase 0 value.

**Rejected alternatives:** full eight-crate split now (premature), keep one crate (keeps the link failure and the circular dependency).

## D7. Withdraw stale changes; do not archive them

**Decision:** Move `turbosheet-complete-dominance`, `phase-0-quick-wins`, and `phase-1-test-runner-core` to `openspec/withdrawn/` with a `WITHDRAWN.md` note. Do not use `openspec archive`, and do not apply their deltas to the main specs.

**Why:** Archiving implies completion. These changes are not complete:

- `turbosheet-complete-dominance`: 67 checked / 223 open; a roadmap presented as a change.
- `phase-0-quick-wins`: 34 checked / 8 open; trace/video end-to-end work is marked done while the active runner hardcodes `None`.
- `phase-1-test-runner-core`: 0 checked / 45 open; `PROGRESS.md` nevertheless declares it complete.

Their content remains in git history. Useful roadmap material is preserved in `docs/roadmap.md`, and the new Phase 0 change supersedes their Phase 0/1 scope.

## D8. Claims ledger and generated status

**Decision:** Every capability, maturity, compatibility, and performance claim in README, PROGRESS, the landing page, and release notes links to a test ID or a published measurement. `STATUS.md` is generated from corpus and conformance results. Remove the "3x faster / 50% less memory" package claim until a reproducible competitor benchmark exists.

**Why:** The README simultaneously calls Chromium "Mature" and "~65% complete", claims zero-copy/no JSON-RPC while the runner uses JSON-RPC over stdout, and the package description states a performance advantage no benchmark measures.

## D9. Delete out-of-scope and unsafe code

**Decision:** Remove swarm, edge/WASM, and stealth from the testing crate; remove the invalid `geckodriver` dependency; stop injecting `--no-sandbox` by default; replace FFI panics with typed errors; replace the five-second dialog auto-accept sleep and fixed actionability polling with event-driven handling.

**Why:** These are either unbuildable, misleading, or unsafe defaults. Keeping them behind features does not make the crate honest. Their history remains in git, and `docs/removed-features.md` records the disposition.

## D10. Phase 0 exit criteria are commands, not checkboxes

**Decision:** Phase 0 is complete only when the real CLI demonstrates the behaviors in `AUDIT.md` §7: a throwing test fails in every reporter with a non-zero exit; syntax errors, top-level throws, and zero tests fail; skips are reported; hook order is exact; a worker crash is attributed; the offline build and `cargo test` pass; the 60-fixture corpus passes; every claim links to evidence; and the OpenSpec tree validates.

**Why:** The previous Phase 0 and Phase 1 were marked complete without running the runner. Counts are not evidence.

## D11. Phase 0 is closed; partial features are frozen (2026-12-11)

**Decision:** Phase 0 is closed at `dde2069` with green CI. Firefox/WebKit completeness (`phase-4-firefox-webkit-completeness`) and video recording (`phase-3-video-recording`) are frozen under `openspec/frozen/` until the runner and engine boundaries are extracted. Work now follows `MISSION.md`: stabilize the Phase 0 exit, then extract the runner/protocol and engine boundaries before adding browser features.

**Why:** Both features build on boundaries that are still inside `turbosheet-core` and `turbosheet-napi`. Completing them first would deepen coupling that Phase 0 deliberately deferred. Freezing is a directory convention, not a completion claim: the tasks and specs are preserved, and neither feature ships until it has a passing conformance suite.

## D12. Reporters stay in `turbosheet-core` for now (2026-12-12)

**Decision:** `extract-runner-protocol` moves the wire protocol, result and plan types into `turbosheet-protocol`, and discovery/scheduling/supervision into `turbosheet-runner`. Reporters remain in `turbosheet-core`, which re-exports the other two crates so CLI, N-API, and tests keep compiling.

**Why:** Reporters only consume `TestResult` and produce text; they have no engine, scheduler, or Node dependency, so moving them again in the same change would add churn without adding test coverage. They move alongside the trace and screenshot formats when that work starts, and the re-exports are deleted then.

## D13. The worker transport is `turbosheet-ipc` (2026-12-12)

**Decision:** The orchestrator–worker wire protocol crate is `turbosheet-ipc` (`crates/turbosheet-ipc`, crate path `turbosheet_ipc`). The name `turbosheet-protocol` is reserved for the typed browser protocol clients — CDP, WebDriver BiDi and WebDriver classic — described in `MISSION.md`.

**Why:** `extract-runner-protocol` gave the transport crate a name the mission had already assigned to the browser protocol layer. Two unrelated things called "the protocol crate" make every import and review comment ambiguous. The crate had no external consumers, so the rename cost one day of its life instead of a breaking change later.

## D15. The engine emits events through a trait sink (2026-12-12)

**Decision:** `turbosheet-engine` defines an `EventSink` boundary. The engine calls it for page, context, dialog, download and network events instead of `crate::network::events::dispatch_event` and the `lazy_static` listener maps. `turbosheet-napi` implements the sink with `ThreadsafeFunction` dispatch, and per-context handles replace `GLOBAL_RECORDER` and `PAGE_OPENER`.

**Why:** the engine cannot be cargo-tested, fuzzed or property-tested while it reaches back into the binding crate for process globals that hold JavaScript threadsafe functions. Moving those modules wholesale into the engine would carry the N-API types with them, which defeats the extraction. The trait keeps the engine pure Rust and leaves exactly one adapter to review.

## D16. P1 exit is proven by three pinned Playwright suites (2026-12-12)

**Decision:** The Phase 1 exit criterion ("three real open-source Playwright suites produce identical outcomes after only an import change") is measured on:

| Suite                           | Path                                  | Inspected commit |
| ------------------------------- | ------------------------------------- | ---------------- |
| `microsoft/playwright-examples` | `tests/`, root `playwright.config.ts` | `4eb82ae`        |
| `sveltejs/kit`                  | `packages/kit/test/apps/basics`       | `7fc7ee1`        |
| `withastro/astro`               | `packages/astro/e2e`                  | `131575e`        |

Each suite is pinned to a commit at implementation time and may change exactly one seam: its config file or its shared test-utils module. Test files stay byte-identical. Unported tests fail closed and are listed in `docs/playwright-compat.md` with a reason; they are never silently skipped.

**Why:** the three suites cover different Playwright surfaces — plain `defineConfig`/`devices`, a `configure()` wrapper over projects plus `webServer`, and a custom `test.extend`-style fixture factory. Splitting them this way makes the failure attributable: a broken config, project, fixture or assertion shows up in the suite that uses it. Suites with a database or backend container were rejected because their setup cost would hide runner defects behind environment noise. `excalidraw` was not selected because its Playwright status could not be verified.

## D14. Supported Node lines are 22, 24 and 26 (2026-12-12)

**Decision:** `package.json` declares `"engines": { "node": "^22 || ^24 || ^26" }`, and CI runs the worker on each line in the `node-matrix` job. Verified against nodejs.org/previous-releases on 2026-12-12: 18 ended 2025-04-30, 20 ended 2026-04-30, 22 is maintenance LTS until 2027-04-30, 24 is active LTS until 2028-04-30, 26 is active LTS until 2029-04-30.

**Why:** `ci-truth-baseline` declared `>=26`, which described the line CI happened to test rather than the supported set. The worker spawns plain `node <entry>` and relies on native type stripping, so every declared line must actually run the module, registry, CLI and framed IPC. Dropping a line is a decision recorded here with its date and reason.

## Open decisions deferred to implementation

These do not change the Phase 0 scope and are tracked in `tasks.md`:

- Which Node LTS lines to pin (decide from the release schedule at implementation time; Node 18/20 are dropped from the Phase 0 support claim).

Resolved during implementation:

- The Phase 0 `page` fixture uses the existing Chromium engine directly (`launch` → `newContext` → `newPage` → `close`). A minimal CDP wrapper would duplicate the chromiumoxide lifecycle that `packages/test/src/browser.ts` already drives, so it would add untested code without removing any. The fixture is verified by the browser meta-fixture, which navigates a `data:` URL and checks a fresh page per test.
- `cli/tsheet.js` stays as a compatibility shim: it delegates `test` to the Rust binary and serves `--version` / `test --help` without loading the native module.
- The local transport is loopback TCP with a one-run token; the framed protocol is unchanged.
