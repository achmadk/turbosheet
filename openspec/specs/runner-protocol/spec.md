# runner-protocol Specification

## Purpose

Defines the worker control channel and CLI contract that make failures attributable, timeouts configurable, and hangs or log corruption impossible.

## Requirements

### Requirement: Dedicated framed control channel

Orchestrator and worker SHALL exchange control messages over a dedicated channel that is separate from stdout and stderr. Frames SHALL be length-prefixed and binary-safe.

#### Scenario: Normal request and response

- **WHEN** the orchestrator sends a run-plan frame
- **THEN** the worker returns a result frame on the same dedicated channel
- **AND** no control message appears on stdout or stderr

#### Scenario: Malformed frame

- **WHEN** the worker or orchestrator receives a frame that cannot be decoded
- **THEN** the connection is closed
- **AND** the affected test is reported as `failed` with a protocol error

#### Scenario: Large payload

- **WHEN** a result contains a payload larger than a single read buffer
- **THEN** the frame is read completely across multiple reads
- **AND** no buffered bytes are discarded

### Requirement: User output is captured, not shared

The worker SHALL capture stdout and stderr produced by user code and SHALL attach the captured output to the owning test's result. User output SHALL NOT be written to the control channel.

#### Scenario: Test logs to stdout

- **WHEN** a test calls `console.log("hello")`
- **THEN** the result for that test contains the captured output `hello`
- **AND** the orchestrator still receives a valid result frame

#### Scenario: Module-level output

- **WHEN** a test file logs during import
- **THEN** the output is attached to the file or first test according to the documented attribution rule
- **AND** the control channel remains uncorrupted

### Requirement: Crash attribution and recovery

A worker exit, browser crash, or renderer crash during a test SHALL produce a `failed` or `interrupted` result naming the test and cause. The orchestrator SHALL start a fresh worker and continue the run.

#### Scenario: Worker exits mid-test

- **WHEN** a worker process exits before returning a result
- **THEN** the in-flight test is reported as `failed` with a worker-crash cause
- **AND** the remaining tests run in a fresh worker

#### Scenario: Browser crashes mid-test

- **WHEN** the browser process exits during a test
- **THEN** the test is reported as `failed` with a browser-crash cause
- **AND** the next test gets a fresh browser or context as configured

#### Scenario: No hang on dead worker

- **WHEN** a worker stops responding
- **THEN** the orchestrator enforces the configured response timeout
- **AND** the test is reported as `timedOut` or `failed`
- **AND** the run completes

### Requirement: Timeouts come from configuration

Per-test timeouts, worker startup timeouts, and response timeouts SHALL be configurable. The worker response timeout SHALL be greater than the configured test timeout, and a timeout SHALL report what was awaited and the last observed state.

#### Scenario: Test timeout

- **WHEN** a test exceeds its configured timeout
- **THEN** the result is `timedOut`
- **AND** the error includes the timeout value and the last known action or assertion

#### Scenario: Startup timeout

- **WHEN** a worker does not become ready within the configured startup timeout
- **THEN** the worker is killed
- **AND** the affected tests are reported as `failed` with a startup error

### Requirement: CLI test command

`tsheet test` SHALL accept test paths or globs, a reporter selection, a worker count, a timeout, and a retry count. It SHALL run the corpus through the real orchestrator and write the selected reporters.

#### Scenario: Run a single file

- **WHEN** the user runs `tsheet test path/to/example.tsheet.ts --reporter=json`
- **THEN** the command executes that file
- **AND** writes valid JSON results
- **AND** exits according to the outcome contract

#### Scenario: No matching files

- **WHEN** the user supplies a path or pattern that matches no test files
- **THEN** the command prints an explicit error
- **AND** exits non-zero

#### Scenario: Reporter selection

- **WHEN** the user selects `list`, `line`, `dot`, `json`, `junit`, `html`, or `github`
- **THEN** the selected reporter receives every result
- **AND** the command does not silently fall back to a different reporter

### Requirement: Graceful shutdown

On SIGINT or SIGTERM, the orchestrator SHALL stop scheduling new tests, ask workers to shut down, wait for a configured grace period, then kill remaining workers. Completed and in-flight results SHALL be flushed to reporters.

#### Scenario: First interrupt

- **WHEN** the user sends SIGINT once
- **THEN** no new tests start
- **AND** in-flight tests are allowed to finish within the grace period
- **AND** reporters receive all available results
- **AND** the process exits non-zero

#### Scenario: Second interrupt

- **WHEN** the user sends a second SIGINT
- **THEN** remaining workers are killed immediately
- **AND** the process exits non-zero without hanging

### Requirement: Runner and protocol build without a JavaScript runtime

`turbosheet-protocol` and `turbosheet-runner` SHALL compile and test without
Node, N-API symbols, or a browser.

#### Scenario: Core runner tests run on any CI target

- **WHEN** `cargo test -p turbosheet-protocol -p turbosheet-runner` runs
- **THEN** it passes on Linux, macOS, and Windows without Node installed

### Requirement: Extraction preserves behaviour

Moving code out of `turbosheet-core` SHALL NOT change any test outcome, wire
frame, or CLI result.

#### Scenario: The corpus is unchanged

- **WHEN** the meta corpus runs after extraction
- **THEN** it reports the same asserted results per fixture as before the move
