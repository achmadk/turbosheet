# quality-gates Specification

## Purpose

Defines the mutation-score floors, fuzz coverage and recorded baselines that make TurboSheet's test suite itself verifiable, so a test that asserts nothing cannot be mistaken for coverage.

## Requirements

### Requirement: Mutation-score floors are enforced in CI

The repository SHALL measure mutation scores for the protocol/runner logic in Rust and for the assertion/runner logic in TypeScript, and CI SHALL fail when a score drops below the recorded floor for that scope.

#### Scenario: A surviving mutant breaks the build

- **WHEN** a change leaves a new mutant alive in the recorded Rust or TypeScript scope
- **THEN** the corresponding CI job exits non-zero
- **AND** the output names the surviving mutant and the file it lives in

### Requirement: The frame decoder survives hostile input

The worker frame decoder SHALL have a fuzz target, and a bounded fuzz run SHALL be part of CI. Malformed input — truncated header, declared length above the limit, declared length that disagrees with the payload — SHALL return an error rather than panic or allocate unbounded memory.

#### Scenario: The fuzzer finds a panic

- **WHEN** the fuzz job observes a panic or an out-of-memory abort in the decode target
- **THEN** the job fails and the crashing input is preserved as a reproducible artifact

### Requirement: Baselines are recorded and reproducible

`MUTATION.md` SHALL record, for each scope, the measured mutation score, the tool and version, the date, the commit, and the exact command that reproduces the run. A floor SHALL only move together with a recorded measurement.

#### Scenario: A reader reruns the baseline

- **WHEN** a contributor runs the command recorded in `MUTATION.md` at the recorded commit
- **THEN** they obtain a score at or above the recorded floor
- **AND** the file states which files are in scope and which are deliberately excluded
