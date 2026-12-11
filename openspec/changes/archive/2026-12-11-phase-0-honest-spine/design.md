# Design

## Context

See `proposal.md` — Why. The current runner is a prototype: a N-API `run_tests` function spawns Node workers with `npx tsx`, evaluates collected functions as strings inside `isolated-vm`, and exchanges newline JSON-RPC over stdout. A clean checkout has no `node_modules`, no generated `js/dist`, and no `.node` binary; `build.rs` reaches for `vp`/`npx` during `cargo build`. The engine, reporters, trace, video, and network code are broad but largely unverified; Phase 0 needs only a thin, real page/context fixture, not the whole engine.

The OpenSpec workspace is also inconsistent: `readme` and `roadmap-section` fail `openspec validate`, and three active changes claim work the code does not do. The design treats those as part of the honesty problem, not as dependencies.

## Goals / Non-Goals

**Goals:**

- A real execution spine: a test file is imported as a module, tests and hooks are live functions, and results are typed and fail-closed.
- A dedicated worker channel with framed messages, captured user output, configurable timeouts, and crash attribution.
- A Rust `tsheet` binary that orchestrates; the N-API crate is only the browser-automation surface used by workers.
- A three-crate workspace whose pure-Rust core can be tested without Node.
- A 60-fixture meta-test corpus that runs through the real CLI in every reporter and blocks false greens in CI.
- A reproducible offline build with a six-target CI matrix, LICENSE, zero warnings, and no silently ignored dependencies or features.
- A claims ledger that makes every document claim traceable to evidence.

**Non-Goals:**

- New browser capabilities (frames, cross-origin iframes, network interception, visual regression, video, coverage, mobile, AI/MCP).
- The full eight-crate target workspace and the `turbosheet-server` wire protocol.
- Full Playwright API compatibility (`test.step`, annotations, projects, dependencies, sharding, merge-reports). Phase 0 ships the subset the meta-corpus needs; Phase 1 expands it.
- A published benchmark. Phase 0 removes unbacked performance claims; the benchmark harness lands in Phase 6.
- Rewriting the engine. Phase 0 fixes only the safety-critical launch, dialog, and FFI-boundary issues and deletes out-of-scope code.

## Decisions

### D1. Phase 0 includes the minimal real runner (Option B)

Phase 0 cannot meet its own exit criteria — a failing test reported as failed by every reporter — while the runner only evaluates strings. Patching `buildRunPlanScript` would still leave closures, imports, and shared hook state impossible, so the string runner is deleted rather than repaired. The minimal real runner (module import, live registrations, typed outcomes, one browser fixture, framed IPC) is pulled into Phase 0. Phase 1 builds fixtures, projects, sharding, and the wider Playwright surface on top of it.

**Alternatives:** strict Phase 0 that fails closed with no runner (honest but cannot satisfy the exit criteria, and delays the only work that de-risks the product); patching the string runner (throwaway, violates “user code is just code”).

### D2. Real module execution with native ESM and runtime type stripping

Workers import the test file directly. The file's top-level code runs once; `test`, `describe`, and hooks register the original function objects in a per-worker registry; the orchestrator sends test IDs and the worker invokes the registered functions. No `fn.toString()`, no `eval`, no `new Function`, no `isolated-vm`.

Phase 0 relies on the runtime's native TypeScript stripping (current Node LTS lines; Node 18 and 20 are dropped). Phase 0 fixtures are plain TypeScript without JSX or decorators. If a file uses syntax the runtime cannot strip, the worker fails that file with a clear, actionable error; it never silently skips it. An oxc-based loader for JSX, decorators, and path aliases is a Phase 1 decision.

**Alternatives:** `isolated-vm` (maintenance mode, C++ toolchain, `--no-node-snapshot`, and the source of the current false green); SWC transform to a string (still requires source reconstruction and loses closures); oxc loader now (valuable, but adds a Rust-to-Node loader hook before the spine exists).

### D3. Typed, fail-closed outcomes

The result model is an enum, not a string:

```
passed | failed | timedOut | skipped | fixme | expectedFailure | flaky | interrupted
```

`TestResult` carries `file`, `testName`, `suitePath`, `project`, `outcome`, `error`, `durationMs`, `attempts[]`, `retries`, `logs`, and `artifacts`. Zero collected tests, collection errors, parse errors, and import errors are failures. Skipped and fixme tests are reported, not removed. A retry that eventually passes is `flaky`, not `passed`. A SIGINT, worker crash, or browser crash is `interrupted` or `failed`, never green. The exit-code contract is part of the model.

**Alternatives:** keep the four-value `TestStatus` and add flags (cannot express flaky/fixme/interrupted without ambiguity); Playwright's status strings verbatim (insufficient for expected failure and interrupted runs).

### D4. Dedicated local IPC with length-prefixed frames

Control messages use a dedicated local channel, not stdout: a Unix domain socket on Unix and a named pipe on Windows, created by the orchestrator with a per-run token. The worker connects and exchanges length-prefixed CBOR frames (`ciborium` in Rust; a small CBOR codec in the worker). The protocol is transport-agnostic so a future inherited-pipe or remote transport can replace it without changing message semantics.

Frames: `hello`, `load`, `loaded`, `run`, `result`, `log`, `error`, `shutdown`. User `console` output and stderr are captured and sent as `log` frames attributed to the active test; they never share the control channel. A closed channel or exited process is a crash; the orchestrator attributes the in-flight test and starts a fresh worker.

**Alternatives:** framed stdin/stdout (simplest, but user logs and child-process output can corrupt it — the current bug); an extra inherited file descriptor (clean on Unix, awkward on Windows and not supported by `std::process::Command` without platform code); loopback TCP (works everywhere but needs authentication and port management; keep as a fallback).

### D5. Orchestration moves out of N-API

The `tsheet` binary owns discovery, planning, scheduling, worker supervision, reporters, and exit codes. Workers use `@turbosheet/test` for registration and the `turbosheet` N-API binding for page/context actions. The N-API crate no longer exposes `run_tests`; orchestration is not a browser operation.

This removes the circular dependency where a N-API function spawned workers that loaded the same N-API module, and it lets `cargo test` exercise the runner without Node symbols.

**Alternatives:** keep `run_tests` in N-API and call it from the JS CLI (current design; circular and untestable); build the full Rust CLI in Phase 1 (delays the spine and leaves the JS orchestrator in place).

### D6. Three-crate workspace first

```
crates/
  turbosheet-core/    protocol, discovery, planning, scheduling, results, config — no napi
  turbosheet-cli/     the tsheet binary — depends on core
  turbosheet-napi/    existing engine + bindings — temporarily owns the engine
```

The root workspace sets `default-members` to `turbosheet-core` and `turbosheet-cli`, so `cargo test` at the root runs pure-Rust tests without Node. The N-API crate is built with `napi build` and tested through Node and the browser E2E job. The engine is extracted into `turbosheet-engine` in Phase 2, when the engine work actually starts.

**Alternatives:** the full eight-crate split now (a large refactor before the spine exists; high risk of stalling); keep one crate (the `cargo test` link failure remains).

### D7. Offline build with a generated JS payload

`build.rs` only verifies that the generated injected-script payload exists and embeds it. It does not invoke `vp`, `npx`, a package manager, or the network. `vp run build:js` is the documented pre-build step; CI runs it before `cargo build`; the npm tarball includes the generated payload. A missing payload fails with the exact command to run.

**Alternatives:** commit `js/dist` (generated churn and review noise); keep the build-time download (unreproducible, violates the build-integrity spec).

### D8. Delete out-of-scope code and remove unsafe defaults

Swarm, edge/WASM, and stealth are deleted from the testing crate. The unused `geckodriver` dependency is removed. Their history remains in git and is noted in `docs/removed-features.md`; if the maintainer wants them later, they ship as separate packages. `--no-sandbox` is no longer injected on Linux; it becomes an explicit opt-in with documentation. Panics across N-API are replaced with typed errors. The fixed five-second dialog sleep is replaced by an event-driven policy: dismiss by default, accept via a configured handler, applied immediately.

**Alternatives:** keep the modules behind features (they still fail to compile or mislead users); keep `--no-sandbox` for convenience (unsafe default and a trust violation); keep auto-accept after a sleep (flaky and surprising).

### D9. Claims ledger and generated status

`CLAIMS.md` is a table of claim → evidence (test ID or published benchmark) → last verified → version. `STATUS.md` is generated by the meta-test runner from the corpus and conformance results. README, PROGRESS, and the landing page link to claim IDs instead of restating numbers. A CI check rejects a claim with no evidence, a performance claim without a published benchmark, and known contradictions (for example, “mature” while the generated status says incomplete).

The invalid `readme` and `roadmap-section` specs are repaired or retired as part of this work; they are not extended with a delta against an invalid structure.

**Alternatives:** manually maintained docs with review (the current drift); delete all claims (loses the product story).

### D10. Withdraw stale changes, do not archive them

`turbosheet-complete-dominance`, `phase-0-quick-wins`, and `phase-1-test-runner-core` move to `openspec/withdrawn/` with a note naming this change and the reason. They are not archived as complete, because their tasks are not true. Useful roadmap material from `turbosheet-complete-dominance` is preserved in `docs/roadmap.md`.

## Risks / Trade-offs

- **Native type stripping cannot handle JSX, decorators, or some path aliases** → Phase 0 fixtures avoid them; unsupported syntax fails loudly; oxc loader is a Phase 1 task.
- **Local socket IPC adds cross-platform surface** → keep the protocol transport-agnostic, test the framing codec independently, and use loopback TCP with a token as a fallback if a platform socket is unreliable.
- **The existing engine is flaky and incomplete** → meta-fixtures use `data:` URLs and a local test server; the Chromium E2E job is separate from pure-Rust tests; engine fixes stay narrow.
- **The three-crate split is incomplete** → `default-members` makes `cargo test` useful now; the engine extraction is explicitly Phase 2, not hidden.
- **Six-target CI is expensive** → cache toolchains and dependencies; build/test all six, run Chromium E2E on Linux; expand E2E after Phase 2.
- **Deleting swarm/edge/stealth may break a user** → document in `docs/removed-features.md`; preserve in git; offer separate packages if requested.
- **Changing dialog behavior from auto-accept to dismiss-by-default may surprise tests** → document the policy; make it configurable; add a meta-fixture for both policies.
- **A 60-fixture corpus can become slow** → data URLs, a local server, small timeouts, parallel files; keep the timeout fixtures bounded.

## Migration Plan

1. **Honesty baseline:** write `AUDIT.md`, `DECISIONS.md`, withdraw the three stale changes, and repair/retire the invalid specs.
2. **Build skeleton:** create the three crates, move the existing code, set `default-members`, remove build-time network access, add `LICENSE`, `rust-toolchain.toml`, and the CI workflow skeleton.
3. **Core contract:** implement the outcome model, `TestResult`, protocol frames, discovery/planning types, and pure-Rust unit/property tests.
4. **Worker runtime:** implement `@turbosheet/test`, real module loading, hook/fixture execution, and the local IPC channel; delete `isolated-vm`, `worker-entry.ts`, and `js-runtime.ts`.
5. **CLI and reporters:** implement `tsheet test`, the seven reporters against the typed result, exit codes, log capture, and crash recovery.
6. **Meta-corpus:** add the 60 fixtures and expected-outcome manifest; run the reporter matrix and wire the CI gate.
7. **Safety and cleanup:** remove `--no-sandbox` injection, FFI panics, the dialog sleep, `geckodriver`, swarm, edge, and stealth; verify zero warnings.
8. **Claims:** write `CLAIMS.md`, generate `STATUS.md`, rewrite README/PROGRESS/landing-page claims, and remove the package performance claim.
9. **Exit verification:** run the six-target CI, the Chromium E2E corpus, the deliberate-failure reporter check, and `cargo test` at the root; record the results in the change summary.

Rollback is a revert of the change. The old runner is not kept behind a flag: leaving a reachable false-green path would violate the product's first rule.

## Open Questions

- Which exact Node LTS lines are in support at implementation time? Decide from the current release schedule and pin them in CI.
- Does `cli/tsheet.js` remain as a compatibility shim that execs the Rust binary, or is it removed once the binary is packaged? Deferrable; it does not change the specs.
- Which local-socket library is used (`interprocess`, platform-specific code, or loopback TCP fallback)? Decide in a short transport spike; the framed protocol is fixed.
- Does the Phase 0 `page` fixture use the existing Chromium engine directly or a minimal CDP wrapper? Decide after the first three meta-fixtures; the spec only requires a real browser fixture.
