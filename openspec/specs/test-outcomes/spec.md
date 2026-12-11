# test-outcomes Specification

## Purpose

Defines the complete, fail-closed set of outcomes the runner can report, so no test can be silently green and every result is comparable across reporters.

## Requirements

### Requirement: Complete outcome vocabulary

The runner SHALL report exactly one outcome for every discovered test: `passed`, `failed`, `timedOut`, `skipped`, `fixme`, `expectedFailure`, `flaky`, or `interrupted`.

#### Scenario: Every outcome is representable

- **WHEN** a test finishes for any supported reason
- **THEN** its result contains one of the eight defined outcomes
- **AND** no reporter receives an unknown or null outcome

#### Scenario: Unknown worker status fails closed

- **WHEN** a worker returns a status outside the defined vocabulary
- **THEN** the runner records the test as `failed` with the raw status in the error message
- **AND** the run exits non-zero

### Requirement: Collection errors are failures

A file that cannot be read, parsed, transformed, or imported SHALL produce a `failed` result that names the file and the error. It SHALL NOT be omitted or reported as passed.

#### Scenario: Syntax error in a test file

- **WHEN** a discovered test file contains a syntax error
- **THEN** the run reports a `failed` result for that file
- **AND** the run exits non-zero

#### Scenario: Top-level throw in a test file

- **WHEN** a test file throws while being imported
- **THEN** the run reports a `failed` result for that file with the thrown message
- **AND** the run exits non-zero

#### Scenario: Zero collected tests

- **WHEN** a requested test file imports successfully but registers no tests
- **THEN** the run reports a `failed` result explaining that no tests were collected
- **AND** the run exits non-zero

#### Scenario: Empty discovery

- **WHEN** discovery matches no files for an explicit test path or pattern
- **THEN** the run reports a run-level error
- **AND** the run exits non-zero

### Requirement: Skipped and fixme tests are reported

Tests marked `skip` or `fixme` SHALL appear in results and in every reporter with their own outcome. They SHALL NOT be removed during planning.

#### Scenario: Skipped test appears in the report

- **WHEN** a test is marked `test.skip`
- **THEN** the result outcome is `skipped`
- **AND** every reporter includes the test in its output

#### Scenario: Fixme is skipped and labeled

- **WHEN** a test is marked `test.fixme`
- **THEN** the test body is not executed
- **AND** the result outcome is `fixme`, not `passed` or `failed`

### Requirement: Expected failure semantics

A test marked `test.fail` SHALL pass only when its body fails. A test marked `test.fail` whose body passes SHALL be reported as `failed`.

#### Scenario: Expected failure occurs

- **WHEN** a `test.fail` body throws
- **THEN** the result outcome is `expectedFailure`
- **AND** the run does not count it as a failure

#### Scenario: Unexpected pass

- **WHEN** a `test.fail` body does not throw
- **THEN** the result outcome is `failed`
- **AND** the error states that the test was expected to fail but passed

### Requirement: Flaky classification

When retries are enabled and a test fails on one attempt and passes on a later attempt, the final outcome SHALL be `flaky`. Every attempt SHALL be recorded with its status, duration, and error.

#### Scenario: Fail then pass

- **WHEN** a test fails on attempt 1 and passes on attempt 2
- **THEN** the result outcome is `flaky`
- **AND** the result records both attempts
- **AND** the run exits zero unless another test failed

#### Scenario: Exhausted retries

- **WHEN** a test fails on every allowed attempt
- **THEN** the result outcome is `failed`
- **AND** the result records every attempt

### Requirement: Interruption is never success

A run interrupted by a signal, a worker crash, or a browser crash SHALL produce `interrupted` or `failed` results for affected tests and SHALL exit non-zero.

#### Scenario: SIGINT during a test

- **WHEN** the user interrupts the run while a test is executing
- **THEN** the affected test is reported as `interrupted`
- **AND** already-completed results are flushed to reporters
- **AND** the process exits non-zero

#### Scenario: Worker dies mid-test

- **WHEN** a worker process exits before returning a result
- **THEN** the in-flight test is reported as `failed` with a worker-crash attribution
- **AND** the run continues with a fresh worker

### Requirement: Reporter consistency

Every reporter SHALL receive the same typed result for each test and SHALL NOT render a non-passed outcome as passed.

#### Scenario: Deliberately failing test in every reporter

- **WHEN** a fixture containing one throwing test is run with each reporter
- **THEN** every reporter identifies the test as failed
- **AND** every machine-readable reporter contains the failure
- **AND** the CLI exits non-zero

### Requirement: Exit-code contract

`tsheet test` SHALL exit zero only when every result is `passed`, `skipped`, `fixme`, `expectedFailure`, or `flaky`. Any `failed`, `timedOut`, or `interrupted` result SHALL produce a non-zero exit.

#### Scenario: Only successful outcomes

- **WHEN** all results are passed, skipped, fixme, expectedFailure, or flaky
- **THEN** the process exits zero

#### Scenario: Any hard failure

- **WHEN** at least one result is failed, timedOut, or interrupted
- **THEN** the process exits non-zero
