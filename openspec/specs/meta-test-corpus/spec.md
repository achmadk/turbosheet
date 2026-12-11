# meta-test-corpus Specification

## Purpose

Defines the fixture corpus and CI gate that prove every runner outcome and hook rule through the real CLI, so a false green cannot merge.

## Requirements

### Requirement: Fixture corpus covers every outcome

The repository SHALL contain at least 60 fixture test files whose expected outcomes cover every value of the outcome vocabulary, every hook-ordering rule, every modifier, and every failure mode named in the Phase 0 scope.

#### Scenario: Corpus inventory is complete

- **WHEN** the meta-test suite starts
- **THEN** it verifies that every required outcome and hook rule has at least one fixture
- **AND** it fails if a required case is missing

#### Scenario: Required failure modes

- **WHEN** the corpus runs
- **THEN** it includes at least one fixture for a throwing test, a parse error, a top-level throw, zero collected tests, a failing `beforeAll`, a failing `beforeEach`, a failing `afterEach`, a timeout, a retry that becomes flaky, a skip, a fixme, an expected failure, a nested suite order, a closure, a static import, shared hook state, and a worker crash

### Requirement: Machine-readable expected outcomes

Every fixture SHALL have a machine-readable expected outcome describing the test names, statuses, hook order, exit code, and required reporter content.

#### Scenario: Expected outcome matches actual

- **WHEN** a fixture runs through the real CLI
- **THEN** the harness compares the actual result to the expected outcome
- **AND** any difference fails the meta-test with a diff

#### Scenario: A deliberate false green is caught

- **WHEN** a fixture that must fail is reported as passed
- **THEN** the meta-test fails
- **AND** the CI job blocks the change

### Requirement: Reporter matrix

The corpus SHALL run against every built-in reporter: `list`, `line`, `dot`, `json`, `junit`, `html`, and `github`.

#### Scenario: Machine-readable reporters are validated

- **WHEN** the corpus runs with `json` and `junit`
- **THEN** the harness parses the output
- **AND** every expected test and status is present

#### Scenario: Human-readable reporters are validated

- **WHEN** the corpus runs with `list`, `line`, and `dot`
- **THEN** each output contains the failing test and the summary counts
- **AND** no failing test is rendered as passed

#### Scenario: HTML and GitHub reporters

- **WHEN** the corpus runs with `html` and `github`
- **THEN** the HTML report contains every result and the failure detail
- **AND** the GitHub reporter emits failure annotations for failing tests

### Requirement: Real CLI execution

The corpus SHALL be executed through the `tsheet test` command, not through a unit-test harness that bypasses discovery, planning, worker IPC, or reporters.

#### Scenario: CLI is the entry point

- **WHEN** the meta-test suite runs a fixture
- **THEN** it invokes the built `tsheet` binary with a real test path
- **AND** it asserts the process exit code and reporter output

#### Scenario: Discovery is exercised

- **WHEN** a fixture is placed in a nested directory
- **THEN** the CLI discovers it using the configured pattern
- **AND** the expected result appears in the report

### Requirement: CI gate

The meta-test corpus SHALL run on every pull request and SHALL block merge when any fixture's actual outcome differs from its expected outcome.

#### Scenario: Green pull request

- **WHEN** every fixture matches its expected outcome
- **THEN** the meta-test job passes
- **AND** the pull request can merge

#### Scenario: False green regression

- **WHEN** a change causes a fixture that must fail to be reported as passed
- **THEN** the meta-test job fails
- **AND** the failure output identifies the fixture, expected outcome, and actual outcome

### Requirement: Corpus is deterministic

Fixtures SHALL use local pages, `data:` URLs, or a controlled test server. They SHALL NOT depend on public network access or wall-clock timing beyond configured timeouts.

#### Scenario: Offline execution

- **WHEN** the corpus runs without public network access
- **THEN** every fixture still produces its expected outcome

#### Scenario: Timeout fixtures are bounded

- **WHEN** a timeout fixture runs
- **THEN** it completes within a small multiple of its configured timeout
- **AND** it does not add minutes to the suite
