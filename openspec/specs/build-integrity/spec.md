# build-integrity Specification

## Purpose

Defines the build, workspace, CI, and safety guarantees that make TurboSheet reproducible, testable without Node, and free of silent stubs or unsafe defaults.

## Requirements

### Requirement: Build is offline and deterministic

`cargo build` SHALL NOT invoke a package manager, download a dependency, or require network access. If generated JavaScript payloads are missing, the build SHALL fail with a message that names the documented pre-build command.

#### Scenario: Clean checkout build

- **WHEN** a contributor runs the documented install and pre-build steps followed by `cargo build --offline`
- **THEN** the build succeeds without network access

#### Scenario: Missing generated payload

- **WHEN** the generated JavaScript payload is missing
- **THEN** the build fails with a clear message naming the pre-build command
- **AND** the build does not attempt `vp`, `npx`, or a download

### Requirement: Pure-Rust core

A `turbosheet-core` crate SHALL contain the runner protocol, planning, configuration, and result types without depending on N-API. `cargo test -p turbosheet-core` SHALL run without a Node runtime or N-API symbols.

#### Scenario: Core tests run standalone

- **WHEN** a developer runs `cargo test -p turbosheet-core`
- **THEN** the tests compile and link without Node
- **AND** no N-API symbol is required

#### Scenario: CLI depends on core

- **WHEN** the `tsheet` binary is built
- **THEN** it uses the core crate for discovery, planning, scheduling, and results
- **AND** it does not require the N-API crate to orchestrate a run

### Requirement: Pinned toolchains

The repository SHALL pin the Rust toolchain, the Node version used by CI, and the package manager version. CI SHALL use the pinned versions.

#### Scenario: Local and CI versions match

- **WHEN** CI builds the project
- **THEN** it uses the versions declared by the repository
- **AND** a version mismatch is visible in the logs

### Requirement: Six-target CI

CI SHALL build and test on Linux, macOS, and Windows for x64 and arm64. It SHALL run formatting, linting, type checking, Rust tests, the meta-test corpus, dependency auditing, and a Chromium E2E job on Linux.

#### Scenario: Full CI run

- **WHEN** a pull request is opened
- **THEN** every target job runs
- **AND** the Chromium E2E job runs the meta-test corpus
- **AND** any failing job blocks merge

#### Scenario: Dependency audit

- **WHEN** CI runs
- **THEN** `cargo-deny` and `cargo-audit` report no unapproved license or vulnerability
- **AND** a failure blocks merge

### Requirement: Zero compiler warnings

The build and `cargo clippy -- -D warnings` SHALL produce zero warnings. `unwrap_used` and `expect_used` SHALL be denied outside test code.

#### Scenario: Warning-free build

- **WHEN** CI builds the default feature set
- **THEN** the compiler emits zero warnings
- **AND** Clippy emits zero warnings

#### Scenario: Unwrap in production code

- **WHEN** production code introduces an `unwrap()` or `expect()`
- **THEN** Clippy fails the build

### Requirement: License is present and linked

The repository SHALL contain an MIT `LICENSE` file, and the README license link SHALL resolve to it.

#### Scenario: License link resolves

- **WHEN** a reader clicks the README license link
- **THEN** the MIT license text is present at the linked path

### Requirement: Feature flags are honest

Every declared Cargo feature SHALL compile and be covered by a test, or SHALL be removed. No feature SHALL be referenced in `cfg` unless it is declared. No dependency SHALL be silently ignored by Cargo.

#### Scenario: Feature matrix builds

- **WHEN** CI builds each declared feature combination that the project claims to support
- **THEN** every build succeeds
- **AND** no warning reports an undeclared feature or an invalid dependency

#### Scenario: Unbuildable feature is removed

- **WHEN** a feature cannot compile or has no test
- **THEN** it is removed from the crate
- **AND** its code is preserved in git history or a separate package

### Requirement: Safe browser defaults

The browser sandbox SHALL be enabled by default. `--no-sandbox` SHALL be available only as an explicit opt-in with documentation. N-API functions SHALL NOT panic across the FFI boundary.

#### Scenario: Default launch

- **WHEN** a browser is launched without explicit unsafe options
- **THEN** the sandbox is enabled
- **AND** no `--no-sandbox` argument is injected

#### Scenario: Container opt-in

- **WHEN** a user explicitly opts out of the sandbox for a container
- **THEN** the launch succeeds with the documented flag
- **AND** the risk is documented

#### Scenario: FFI error path

- **WHEN** an N-API function encounters an internal error
- **THEN** it returns a typed JavaScript error
- **AND** it does not panic or abort the process

### Requirement: Event-driven engine waits

Dialog handling and engine polling SHALL be event-driven. Fixed sleeps SHALL NOT be used to wait for a dialog, navigation, or actionability condition.

#### Scenario: Dialog opens

- **WHEN** a JavaScript dialog opens
- **THEN** the configured policy is applied immediately
- **AND** no fixed five-second sleep delays the action

#### Scenario: Actionability wait

- **WHEN** an action waits for an element to become actionable
- **THEN** the wait resolves on a relevant DOM, animation-frame, navigation, or network event
- **AND** the engine does not rely on a fixed polling interval as its primary mechanism

### Requirement: Out-of-scope code is removed or quarantined

Swarm, edge/WASM, and stealth SHALL be removed from the testing product. They SHALL NOT remain as unbuildable or silently disabled code in the main crate.

#### Scenario: Crate contents are honest

- **WHEN** a developer inspects the crate
- **THEN** every module compiles
- **AND** no anti-bot stealth feature is part of the testing product
- **AND** swarm and edge code are absent or in a separately documented package

### Requirement: Closed phases point at their archive

The repository SHALL identify Phase 0 as closed and SHALL link its exit evidence
to `openspec/changes/archive/2026-12-11-phase-0-honest-spine/`.

#### Scenario: A reader follows the Phase 0 gate

- **WHEN** a reader opens the Phase 0 gate in `AUDIT.md`
- **THEN** the linked change path exists under `openspec/changes/archive/`
- **AND** the closure commit is named

### Requirement: Partial features are frozen outside the active set

Firefox/WebKit completeness and video recording SHALL live under
`openspec/frozen/` and SHALL NOT appear in `openspec list`.

#### Scenario: Listing active changes

- **WHEN** `openspec list --json` runs
- **THEN** neither frozen change appears
- **AND** `openspec/frozen/README.md` explains why each is frozen

### Requirement: The active change list contains only work in flight

`openspec list` SHALL NOT show a change that is archived, frozen, or complete.
A change that claims completion SHALL have zero unchecked tasks and passing
acceptance evidence.

#### Scenario: A complete change is archived

- **WHEN** a change's tasks are all checked and its acceptance tests pass
- **THEN** it moves to `openspec/changes/archive/YYYY-MM-DD-<name>` and leaves the active list

### Requirement: Frozen work records its prerequisite

A change that cannot proceed SHALL live under `openspec/frozen/` and SHALL name
the prerequisite that reopens it.

#### Scenario: A frozen change is inspected

- **WHEN** a reader opens `openspec/frozen/README.md`
- **THEN** every frozen change and its reopening prerequisite are listed

### Requirement: Engine behaviour is tested on every pull request

CI SHALL run the browser fixtures through the real CLI and SHALL fail when a
recorded outcome changes.

#### Scenario: An engine regression turns CI red

- **WHEN** a change breaks a browser fixture outcome
- **THEN** the browser job fails and names the fixture and the expected outcome

### Requirement: Warning and lint policy is enforced or recorded

The repository SHALL either fail on a lint warning or record the accepted
warnings in the claims ledger with a date and reason. `unwrap_used` and
`expect_used` SHALL be denied in `turbosheet-core` and `turbosheet-cli`.

#### Scenario: A new unwrap fails the build

- **WHEN** a non-test `unwrap()` is added to `turbosheet-core`
- **THEN** clippy fails the check job

### Requirement: Supported Node versions are declared

`package.json` SHALL declare every Node LTS line still in support that the worker and corpus run on, and CI SHALL run the worker on each declared line. Supported lines SHALL be verified against Node's release schedule at the time of the change. Dropping a line SHALL be recorded as a decision, not left implicit.

#### Scenario: An unsupported Node version is visible

- **WHEN** a contributor reads `package.json`
- **THEN** `engines.node` enumerates the supported lines
- **AND** Node 18 and 20 are excluded

#### Scenario: Every declared line is tested

- **WHEN** CI runs on a pull request
- **THEN** a job matrix covers exactly the declared lines
- **AND** each entry runs the worker test suite and at least one fixture through the real CLI

#### Scenario: Dropping support is deliberate

- **WHEN** a supported line is removed from `engines.node`
- **THEN** `DECISIONS.md` records the removal, its date and the reason

### Requirement: Transport crate names state what they transport

The crate implementing the orchestrator–worker wire protocol SHALL be named `turbosheet-ipc`. The name `turbosheet-protocol` SHALL be reserved for the browser protocol clients described in `MISSION.md`.

#### Scenario: A contributor looks for the protocol crate

- **WHEN** `cargo metadata --no-deps` runs
- **THEN** it lists `turbosheet-ipc` for the worker transport
- **AND** it does not list `turbosheet-protocol`

#### Scenario: The reserved name stays available

- **WHEN** a reader opens `DECISIONS.md`
- **THEN** D13 states what `turbosheet-ipc` owns and that `turbosheet-protocol` is reserved for CDP, WebDriver BiDi and WebDriver classic clients
