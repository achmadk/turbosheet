# real-module-execution Specification

## Purpose

Defines how workers execute test files as ordinary ES modules with live functions, so imports, closures, and state shared between hooks and tests behave as normal JavaScript.

## Requirements

### Requirement: Test files are imported as modules

The worker SHALL load a discovered test file through the runtime's ES-module loader. Top-level code SHALL execute once per file load, and static and dynamic imports SHALL resolve normally.

#### Scenario: Static import is available

- **WHEN** a test file imports a helper module
- **THEN** the helper's exported functions are callable from tests and hooks
- **AND** no source string is evaluated in place of the import

#### Scenario: Top-level await is supported

- **WHEN** a test file uses top-level `await`
- **THEN** the file finishes evaluating before its tests are registered
- **AND** the awaited value is available to the registered tests

#### Scenario: Module-level state is shared

- **WHEN** a test file defines a module-level constant or mutable object
- **THEN** every test and hook in that file sees the same object
- **AND** mutations are visible across the file's tests

### Requirement: Test and hook functions are live objects

`test`, `describe`, and hook registrations SHALL receive the original function objects and SHALL invoke them directly. The runner SHALL NOT serialize functions to source text or reconstruct them with `eval` or `new Function`.

#### Scenario: Closure captures surrounding state

- **WHEN** a test function closes over a variable declared in its enclosing scope
- **THEN** the test reads and writes that variable when it runs
- **AND** the observed value matches normal JavaScript closure semantics

#### Scenario: Hook and test share state

- **WHEN** a `beforeEach` hook assigns to a variable that a test later reads
- **THEN** the test sees the assignment
- **AND** the assignment does not require a global or a serialized payload

#### Scenario: No source reconstruction

- **WHEN** a test function contains a comment, a nested function, or a non-serializable value
- **THEN** the runner executes the original function unchanged
- **AND** the runner does not require `fn.toString()` for execution

### Requirement: Hook scope and ordering

Hooks SHALL be scoped to their enclosing suite. `beforeAll` and `beforeEach` SHALL run parent-first; `afterEach` and `afterAll` SHALL run child-first. Each `afterAll` SHALL run at most once per suite instance.

#### Scenario: Nested suite order

- **WHEN** a parent suite and a child suite each register all four hooks around one test
- **THEN** the observed order is parent `beforeAll`, parent `beforeEach`, child `beforeEach`, test, child `afterEach`, parent `afterEach`, child `afterAll`, parent `afterAll`
- **AND** each hook runs exactly once

#### Scenario: beforeAll failure skips descendants

- **WHEN** a suite's `beforeAll` throws
- **THEN** every test in that suite and its descendant suites is reported as `skipped` with the hook error
- **AND** the suite's `afterAll` still runs once

#### Scenario: beforeEach failure fails the test

- **WHEN** a `beforeEach` hook throws
- **THEN** the test is reported as `failed` with the hook error
- **AND** the test body is not executed
- **AND** the matching `afterEach` hooks still run

#### Scenario: afterEach failure fails the test

- **WHEN** an `afterEach` hook throws after a passing test
- **THEN** the test is reported as `failed` with the hook error
- **AND** remaining `afterEach` hooks still run

### Requirement: Fixtures have explicit scope and teardown

The runner SHALL support test-scoped and worker-scoped fixtures. A fixture SHALL receive a `use` function, and teardown SHALL run in reverse setup order after the fixture's scope ends.

#### Scenario: Test-scoped fixture lifecycle

- **WHEN** a test uses a test-scoped fixture
- **THEN** setup runs before the test
- **AND** teardown runs after the test and after its `afterEach` hooks
- **AND** a fresh fixture value is created for the next test

#### Scenario: Worker-scoped fixture lifecycle

- **WHEN** multiple tests in one worker use a worker-scoped fixture
- **THEN** setup runs once for the worker
- **AND** teardown runs once when the worker finishes

#### Scenario: Fixture setup failure

- **WHEN** a fixture's setup throws
- **THEN** the dependent test is reported as `failed` with the fixture error
- **AND** the test body is not executed
- **AND** already-created fixtures are torn down

### Requirement: Test isolation by default

Each test SHALL receive a fresh page and context by default. Worker-scoped state MAY persist across tests in the same worker, but test-scoped browser state SHALL NOT leak between tests.

#### Scenario: Context does not leak

- **WHEN** one test navigates or writes storage in its context
- **THEN** the next test starts with a fresh context
- **AND** the next test cannot observe the previous test's navigation or storage

#### Scenario: Worker state persists

- **WHEN** a worker-scoped fixture increments a counter
- **THEN** later tests in the same worker observe the incremented value

### Requirement: Modifiers apply to real registrations

`test.only`, `test.skip`, `test.fixme`, `test.fail`, `test.slow`, and the `describe` variants SHALL affect the live registered tests and suites, including nested suites.

#### Scenario: Only focuses the run

- **WHEN** one test is marked `only`
- **THEN** only that test and tests inside an `only` suite execute
- **AND** all other tests are reported as skipped or omitted according to the documented focus rule

#### Scenario: Skip applies to a suite

- **WHEN** a suite is marked `skip`
- **THEN** every test in that suite and its descendants is reported as `skipped`
- **AND** no hook in the skipped suite executes

#### Scenario: Slow multiplies the timeout

- **WHEN** a test is marked `slow`
- **THEN** its configured timeout is multiplied by three
- **AND** the result records the effective timeout
