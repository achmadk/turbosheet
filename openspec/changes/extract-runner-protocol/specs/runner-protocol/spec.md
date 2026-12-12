# Spec Delta

## ADDED Requirements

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
