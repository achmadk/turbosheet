# Tasks

## 1. Honesty baseline

- [x] 1.1 Confirm `AUDIT.md` records every confirmed, refuted, and partial finding with a file:line reference and a reproduction command; verify with `test -s AUDIT.md` and by re-running each listed reproduction
- [x] 1.2 Confirm `DECISIONS.md` records Option B, the outcome model, the three-crate split, and the withdrawal decision; verify each decision names its approving context and links the affected artifacts
- [x] 1.3 Move `turbosheet-complete-dominance`, `phase-0-quick-wins`, and `phase-1-test-runner-core` to `openspec/withdrawn/` with a `WITHDRAWN.md` note in each; verify `openspec list` no longer reports them and `git log --follow` still reaches their history
- [x] 1.4 Repair `openspec/specs/readme/spec.md` and `openspec/specs/roadmap-section/spec.md` to valid structure or retire them with a recorded reason; verify `openspec validate readme --type spec` and `openspec validate roadmap-section --type spec` pass or the specs are absent
- [x] 1.5 Add a repository check that every remaining spec has `## Purpose` and `## Requirements`; verify the check fails on a deliberately malformed fixture spec and passes on the tree

## 2. Workspace and build integrity

- [x] 2.1 Pin the Rust toolchain, Node version, and package manager version in `rust-toolchain.toml`, `.node-version`, and `package.json`; verify CI logs print the pinned versions and a local `rustc --version` matches
- [x] 2.2 Create `crates/turbosheet-core`, `crates/turbosheet-cli`, and `crates/turbosheet-napi`; move the existing `src/` into the N-API crate and set `default-members` to core and CLI; verify `cargo metadata` reports three packages and the expected default members
- [x] 2.3 Add a smoke test to `turbosheet-core` and verify `cargo test -p turbosheet-core` compiles and passes without Node or N-API symbols
- [x] 2.4 Rewrite `build.rs` to verify the generated injected-script payload and embed it without invoking `vp`, `npx`, or the network; verify `cargo build --offline` succeeds with the payload and fails with a message naming the pre-build command without it
- [x] 2.5 Add the MIT `LICENSE` file and point the README license link at it; verify the file exists and the link resolves
- [x] 2.6 Remove the unused `geckodriver` dependency; verify `cargo tree` no longer emits the invalid-dependency warning and `cargo metadata` resolves
- [x] 2.7 Remove swarm, edge/WASM, and stealth from the testing crate and record them in `docs/removed-features.md`; verify `cargo build --all-features` succeeds and no `swarm` or `edge` feature remains in `Cargo.toml`
- [x] 2.8 Add `.github/workflows/ci.yml` with the six-target matrix, `cargo fmt --check`, `cargo clippy -- -D warnings`, `cargo test`, and `vp check`; verify the workflow with `actionlint` and confirm every job is wired to a real command

## 3. Core contract

- [x] 3.1 Define the `Outcome` enum with `passed`, `failed`, `timedOut`, `skipped`, `fixme`, `expectedFailure`, `flaky`, and `interrupted`; verify serialization round-trips each value in a unit test
- [x] 3.2 Define `TestResult` with file, test name, suite path, project, outcome, error, duration, attempts, retries, logs, and artifacts; verify a round-trip test preserves every field
- [x] 3.3 Implement fail-closed collection results so parse errors, import errors, top-level throws, and zero collected tests become `failed`; verify table tests cover each case and assert a non-zero exit
- [x] 3.4 Implement skip, fixme, expected-failure, and flaky classification; verify unit tests cover skip retention, fixme non-execution, unexpected pass, fail-then-pass, and exhausted retries
- [x] 3.5 Implement the exit-code contract as a pure function; verify table tests return zero only for passed, skipped, fixme, expectedFailure, and flaky
- [x] 3.6 Define protocol frames (`hello`, `load`, `loaded`, `run`, `result`, `log`, `error`, `shutdown`) with a length-prefixed binary codec; verify tests cover round-trip, a payload larger than one read buffer, and a malformed frame
- [x] 3.7 Define discovery and planning types, and implement `PlanBuilder` so skipped tests are retained and every plan carries its real file path; verify unit tests assert the file path and the presence of skipped tests
- [x] 3.8 Implement hook ordering in the plan: `beforeAll`/`beforeEach` parent-first, `afterEach`/`afterAll` child-first, each `afterAll` once; verify a unit test asserts the exact order
- [x] 3.9 Define test, startup, and response timeout configuration and reject a response timeout not greater than the test timeout; verify unit tests cover valid and invalid combinations
- [x] 3.10 Define the reporter input interface and a recording fake reporter; verify a test asserts every outcome is delivered unchanged

## 4. Worker runtime

- [x] 4.1 Create `packages/test` exposing `@turbosheet/test` with `test`, `describe`, and hooks that capture live function objects; verify unit tests register closures, spies, and non-serializable values without source reconstruction
- [x] 4.2 Implement real ES-module loading in the worker; verify fixtures for a static import, top-level `await`, and a mutable module-level object all pass and share state
- [x] 4.3 Implement hook execution with suite scope and ordering; verify a nested-suite fixture observes parent `beforeAll`, parent `beforeEach`, child `beforeEach`, test, child `afterEach`, parent `afterEach`, child `afterAll`, parent `afterAll`
- [x] 4.4 Assert `afterAll` runs at most once per suite; verify a counting fixture reports exactly one invocation
- [x] 4.5 Implement test-scoped and worker-scoped fixtures with reverse-order teardown; verify fixtures for setup order, teardown after `afterEach`, fresh per-test values, worker persistence, and setup failure
- [x] 4.6 Implement modifiers `only`, `skip`, `fixme`, `fail`, and `slow`; verify fixtures for focused runs, suite skip, expected failure, unexpected pass, and tripled timeout
- [x] 4.7 Implement default test isolation with a fresh page and context per test; verify a browser fixture cannot observe the previous test's navigation or storage
- [x] 4.8 Implement the worker side of the framed control channel and capture `console` plus stderr as attributed log frames; verify a test that logs does not corrupt the result frame and the log appears on the owning result
- [x] 4.9 Implement worker startup, readiness, and response timeouts from configuration; verify a deliberately hung worker is reported `timedOut` and the run completes
- [x] 4.10 Detect worker and browser exits and attribute them to the in-flight test; verify a fixture that kills its worker produces a `failed` result with a crash cause and the next test runs in a fresh worker
- [x] 4.11 Delete `isolated-vm`, `worker-entry.ts`, and `js-runtime.ts`; verify no runtime path contains `fn.toString`, `new Function`, `eval`, or `isolated-vm`
- [x] 4.12 Resolve the Node loader scope: support native TypeScript stripping for Phase 0 fixtures and fail unsupported syntax loudly; verify a JSX or decorator fixture produces a clear file-level failure rather than a skip

## 5. CLI and reporters

- [ ] 5.1 Implement `tsheet test` discovery for explicit paths and globs; verify an integration test finds a nested fixture and an explicit path
- [ ] 5.2 Implement the scheduler with configurable worker count and retries; verify tests assert worker reuse, retry attempts, and no duplicate results
- [ ] 5.3 Implement `list`, `line`, `dot`, `json`, `junit`, `html`, and `github` reporters against `TestResult`; verify golden tests for each reporter and a deliberate-failure test for each format
- [ ] 5.4 Implement exit codes for success, failure, no matching files, and zero collected tests; verify CLI integration tests assert each code
- [ ] 5.5 Implement graceful shutdown on the first and second SIGINT/SIGTERM; verify a harness test observes no new tests, flushed reporters, and a non-zero exit
- [ ] 5.6 Implement crash recovery in the orchestrator; verify the worker-death fixture yields an attributed failure and the remaining tests complete
- [ ] 5.7 Decide whether `cli/tsheet.js` becomes a compatibility shim or is retired, and implement the decision; verify `tsheet --version` and `tsheet test --help` work from a clean install
- [ ] 5.8 Attach captured logs to JSON, JUnit, HTML, and terminal reporters according to the documented rule; verify a logging fixture appears in each reporter
- [ ] 5.9 Resolve the transport open question with a short spike comparing a local socket, inherited descriptor, and loopback TCP; verify the chosen transport passes the protocol codec tests on Linux, macOS, and Windows

## 6. Meta-test corpus

- [ ] 6.1 Add at least 60 fixture files and an expected-outcome manifest covering every outcome, hook rule, modifier, and required failure mode; verify an inventory test fails when a required case is deleted
- [ ] 6.2 Implement the harness that invokes the built `tsheet` binary and compares actual results to expected outcomes; verify a mismatch fails with a fixture/expected/actual diff
- [ ] 6.3 Add a deliberate false-green fixture and verify the harness fails when a must-fail test is reported as passed
- [ ] 6.4 Run the corpus through all seven reporters and assert machine-readable and human-readable content; verify the reporter matrix test passes for each reporter
- [ ] 6.5 Make the corpus deterministic with `data:` URLs and a local test server; verify it passes with public network access disabled and each timeout fixture stays bounded
- [ ] 6.6 Wire the corpus into CI as a required job; verify `actionlint` and a forced fixture mismatch both fail the job
- [ ] 6.7 Resolve the page-fixture open question by prototyping the existing Chromium engine and a minimal CDP wrapper against the first three meta-fixtures; verify the chosen fixture launches a real browser and closes it per test

## 7. Safety and engine honesty

- [ ] 7.1 Remove the default `--no-sandbox` injection and add a documented explicit opt-in; verify a launch-argument test sees no `--no-sandbox` by default and the opt-in path works
- [ ] 7.2 Replace panics across the N-API boundary with typed JavaScript errors; verify a forced error path returns an exception and the process stays alive
- [ ] 7.3 Replace the fixed five-second dialog sleep with an event-driven policy that dismisses by default and accepts via configuration; verify a dialog fixture completes without the sleep and both policies are covered
- [ ] 7.4 Replace fixed actionability polling as the primary wait with event-driven DOM, animation-frame, navigation, or network signals; verify an actionability fixture resolves on the event and does not depend on a fixed interval
- [ ] 7.5 Audit `unimplemented!()`, `todo!()`, and silent `Ok(())` trait defaults in compiled modules; verify each is implemented, returns a typed unsupported error, or is deleted, and record the disposition in `docs/removed-features.md`
- [ ] 7.6 Remove or quarantine any remaining module that does not compile under a claimed feature set; verify `cargo build --all-features` and the feature-matrix CI job both pass

## 8. Claims ledger

- [ ] 8.1 Create `CLAIMS.md` mapping every capability, maturity, compatibility, and performance claim to a test ID or published measurement; verify every row has evidence and a last-verified field
- [ ] 8.2 Create the `STATUS.md` generator that derives the feature matrix and completion percentages from corpus and conformance results; verify a test regenerates it and detects manual drift
- [ ] 8.3 Rewrite README.md, PROGRESS.md, and the landing page to link claim IDs instead of restating unbacked numbers; verify the claims check passes and no unlinked performance claim remains
- [ ] 8.4 Remove the unmeasured "3x faster / 50% less memory" package description; verify `package.json` contains no speed or memory claim
- [ ] 8.5 Add the CI claims check for claims without evidence and known contradictions such as "mature" versus an incomplete generated status; verify injected contradictions fail the check

## 9. Integration and exit verification

- [ ] 9.1 Follow the documented clean-checkout install and pre-build steps, then run `cargo build --offline`, `cargo test`, `vp check`, and `vp test`; verify every command succeeds without undocumented steps
- [ ] 9.2 Run the full CI matrix on Linux, macOS, and Windows for x64 and arm64; verify every job passes and the logs show the pinned toolchains
- [ ] 9.3 Run one deliberately failing fixture through all seven reporters and the real CLI; verify every reporter shows the failure and every invocation exits non-zero
- [ ] 9.4 Run the audit's false-green reproduction against the new runner; verify a throwing test is reported failed and the old string-evaluation path is unreachable
- [ ] 9.5 Record the exit-verification commands and outputs in the change summary and link them from `AUDIT.md`; verify every Phase 0 success claim points to a passing command

## Workflow follow-up

- Archive this change after the maintainer review and after task groups 1-9 are complete.
- Apply the new capability specs to `openspec/specs/` and verify `openspec validate --all` passes.
- Verify the archived change no longer appears as active and that withdrawn changes remain under `openspec/withdrawn/`.
