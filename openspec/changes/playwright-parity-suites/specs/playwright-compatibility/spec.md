# Spec Delta

## ADDED Requirements

### Requirement: Pinned upstream suites run through one seam

The parity harness SHALL run each selected Playwright suite from its pinned commit, with exactly one repository file changed so the suite resolves TurboSheet's API instead of `@playwright/test`, and SHALL fail when any test file differs from the pinned upstream version.

#### Scenario: A test file is edited during porting

- **WHEN** a file under the suite's test directory differs from the pinned commit's copy
- **THEN** the harness fails and names the file
- **AND** no parity result is recorded

#### Scenario: Upstream commit is unreachable

- **WHEN** the pinned commit cannot be fetched
- **THEN** the harness fails instead of testing the repository's default branch

### Requirement: Outcomes are compared, not inspected

The harness SHALL run each suite with Playwright and with TurboSheet and SHALL compare per-test outcomes, retries and skip reasons. A difference SHALL fail the run unless the test is recorded as an upstream flake with evidence.

#### Scenario: One test fails only under TurboSheet

- **WHEN** the comparator finds a test that passed under Playwright and failed under TurboSheet
- **THEN** the job fails and prints the test name, both outcomes and the TurboSheet error

#### Scenario: Upstream test is flaky

- **WHEN** a test fails in the Playwright run and passes under TurboSheet
- **THEN** the comparator fails unless the test is listed as an upstream flake with a link to the recorded Playwright attempt

### Requirement: Unported tests fail closed

A test that cannot run under TurboSheet SHALL be reported as failed and listed in `docs/playwright-compat.md` with its reason. The harness SHALL NOT convert an unported test into a skip.

#### Scenario: Unsupported Playwright API is reached

- **WHEN** a suite uses an API TurboSheet does not implement
- **THEN** the affected test fails with an error naming the missing API
- **AND** the compatibility record lists the test and the API

### Requirement: Parity evidence is reproducible

Each recorded run SHALL include the suite commit, Playwright and TurboSheet versions, the machine and operating system, both raw result files and the comparison output.

#### Scenario: A reader reruns a recorded result

- **WHEN** a reader opens `evidence/parity/<suite>/<date>/`
- **THEN** they can identify the exact suite commit and versions used
- **AND** rerunning the recorded command reproduces the same comparison
