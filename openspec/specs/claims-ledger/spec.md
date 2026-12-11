# claims-ledger Specification

## Purpose

Defines how TurboSheet proves its own claims, so the README, PROGRESS report, landing page, and release notes never state an unverified capability or performance number.

## Requirements

### Requirement: Every claim links to evidence

Every capability, maturity, compatibility, and performance claim in README.md, PROGRESS.md, the landing page, and release notes SHALL link to a test identifier or a published measurement.

#### Scenario: Claim with evidence

- **WHEN** a document states that a feature works
- **THEN** the claim includes a link to the test or measurement that proves it

#### Scenario: Claim without evidence

- **WHEN** a claim has no test or measurement link
- **THEN** the claims check fails
- **AND** the claim is removed or marked unverified

### Requirement: Performance claims require a published benchmark

TurboSheet SHALL NOT state a speed or memory advantage unless it comes from the latest published benchmark run with a date, hardware description, and pinned competitor versions.

#### Scenario: Package description

- **WHEN** the package metadata describes TurboSheet
- **THEN** it contains no unmeasured speed or memory claim

#### Scenario: Benchmark-gated claim

- **WHEN** a performance claim is added
- **THEN** it cites the published benchmark run that produced it
- **AND** the benchmark scripts and raw data are available

### Requirement: Maturity is generated from results

The feature matrix and completion percentages SHALL be generated from test results, not hand-written. A capability SHALL be marked mature or complete only when its conformance suite passes on every engine it claims.

#### Scenario: Engine maturity

- **WHEN** an engine is described as mature
- **THEN** its conformance suite passes for the claimed feature set
- **AND** the result is linked from the matrix

#### Scenario: Percentage status

- **WHEN** a completion percentage appears in a document
- **THEN** it is derived from the same evidence source as the matrix
- **AND** it is not manually maintained

### Requirement: Known contradictions are checked

The repository SHALL include an automated check for contradictions between documents and code, including maturity labels that conflict with completion reports and serialization claims that conflict with the worker protocol.

#### Scenario: Maturity contradiction

- **WHEN** the README calls an engine mature while the generated status says it is incomplete
- **THEN** the claims check fails

#### Scenario: Serialization contradiction

- **WHEN** a document claims zero-copy or no JSON-RPC while the runner uses a serialized worker protocol
- **THEN** the claims check fails

### Requirement: Invalid OpenSpec specs are repaired or retired

The `readme` and `roadmap-section` specs SHALL be repaired to valid OpenSpec structure or retired. `openspec validate` SHALL pass for every remaining spec.

#### Scenario: Spec validation

- **WHEN** the repository's specs are validated
- **THEN** every spec has a `## Purpose` and `## Requirements` section
- **AND** no spec contains only a delta section

#### Scenario: Retired spec

- **WHEN** a spec is retired instead of repaired
- **THEN** the change records why
- **AND** no document still links to it as current

### Requirement: Withdrawn changes are not presented as complete

Changes withdrawn from the active set SHALL be stored under `openspec/withdrawn/` with a note explaining why. They SHALL NOT appear as active changes or as archived completions.

#### Scenario: Withdrawn change location

- **WHEN** a change is withdrawn
- **THEN** its directory is under `openspec/withdrawn/`
- **AND** it contains a note naming the superseding change or decision

#### Scenario: Active change list

- **WHEN** `openspec list` runs
- **THEN** withdrawn changes do not appear as active
- **AND** they are not counted as completed
