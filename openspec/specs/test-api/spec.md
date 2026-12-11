# test-api Specification

## Purpose

Defines the Playwright-compatible assertion and test-metadata surface, so a suite can migrate by changing imports without losing failure visibility.

## Requirements

### Requirement: Web-first assertions poll the engine

A matcher applied to a page or locator SHALL delegate to the engine's polling assertion and SHALL resolve when the condition becomes true or fail at the configured timeout. `not` SHALL invert the condition without disabling polling.

#### Scenario: Locator condition becomes true later

- **WHEN** `expect(locator).toHaveText("Ready")` runs before the element has that text
- **THEN** the assertion resolves as soon as the text matches
- **AND** the test is reported `passed`

#### Scenario: Locator assertion times out

- **WHEN** a web-first assertion never becomes true within the configured timeout
- **THEN** it throws an error naming the matcher, the locator, and the last observed state

#### Scenario: Negated assertion

- **WHEN** `expect(locator).not.toBeVisible()` runs while the element is visible and later hidden
- **THEN** the assertion resolves after the element is hidden
- **AND** it fails if the element is still visible at timeout

### Requirement: Value assertions fail closed

A matcher applied to a non-page, non-locator value SHALL compare synchronously and SHALL throw with the expected and received values on mismatch. It SHALL NOT poll, retry, or report a mismatch as passing.

#### Scenario: Primitive mismatch

- **WHEN** `expect(1).toBe(2)` runs
- **THEN** the test is reported `failed`
- **AND** the error contains both `1` and `2`

#### Scenario: Structural equality

- **WHEN** `expect({ a: [1, 2] }).toEqual({ a: [1, 2] })` runs
- **THEN** the assertion passes

#### Scenario: Expecting a throw that does not happen

- **WHEN** `expect(() => 1).toThrow()` runs
- **THEN** the test is reported `failed`
- **AND** the error states that no exception was thrown

### Requirement: Steps are recorded and failures propagate

`test.step(title, body)` SHALL run the body inline, record a step with its title, duration, and nested steps in execution order, and SHALL rethrow any error after recording it so the test outcome remains failed.

#### Scenario: Nested steps keep order and timing

- **WHEN** a test runs an outer step containing two inner steps
- **THEN** the result contains the outer step with both children in execution order
- **AND** every step has a non-negative duration

#### Scenario: A failing step fails the test

- **WHEN** a step body throws
- **THEN** the element is recorded with its error
- **AND** the test outcome is `failed`, not `passed`

### Requirement: Test info is available only inside a test

`test.info()` SHALL return the running test's `title`, `titlePath`, `retry`, `workerIndex`, and a mutable `annotations` array. It SHALL throw when called outside a running test.

#### Scenario: Metadata and mutation inside a test

- **WHEN** a test calls `test.info()`
- **THEN** it receives the current title, title path, retry index, and worker index
- **AND** an annotation pushed onto `annotations` appears on the result

#### Scenario: Called outside a test

- **WHEN** `test.info()` is called at module scope or after a test finishes
- **THEN** it throws an error stating that no test is running

### Requirement: Steps and annotations reach reporters

The worker SHALL return `steps` and `annotations` on each test result, and the JSON and HTML reporters SHALL render them. A result that omits both fields SHALL still decode and render.

#### Scenario: JSON report contains step data

- **WHEN** a test with steps and annotations finishes
- **THEN** the JSON report contains the step tree with durations and the annotations

#### Scenario: Older result without the fields

- **WHEN** a result payload has no `steps` or `annotations`
- **THEN** it decodes successfully
- **AND** reporters render it as a test with no steps or annotations

### Requirement: The API surface has no silent stubs

Every exported assertion or test method SHALL be implemented. Playwright APIs outside this change SHALL be absent from the exports rather than exported as no-ops.

#### Scenario: Unsupported surface is absent

- **WHEN** a consumer inspects the `@turbosheet/test` exports
- **THEN** every exported matcher and method behaves as specified
- **AND** unsupported names such as `test.step.skip` are not exported
