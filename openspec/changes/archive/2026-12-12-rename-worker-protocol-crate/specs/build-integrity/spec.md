# Spec Delta

## ADDED Requirements

### Requirement: Transport crate names state what they transport

The crate implementing the orchestrator–worker wire protocol SHALL be named `turbosheet-ipc`. The name `turbosheet-protocol` SHALL be reserved for the browser protocol clients described in `MISSION.md`.

#### Scenario: A contributor looks for the protocol crate

- **WHEN** `cargo metadata --no-deps` runs
- **THEN** it lists `turbosheet-ipc` for the worker transport
- **AND** it does not list `turbosheet-protocol`

#### Scenario: The reserved name stays available

- **WHEN** a reader opens `DECISIONS.md`
- **THEN** D13 states what `turbosheet-ipc` owns and that `turbosheet-protocol` is reserved for CDP, WebDriver BiDi and WebDriver classic clients
