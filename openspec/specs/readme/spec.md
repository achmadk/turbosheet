# readme Specification

## Purpose

Defines the required content of the project README and the honesty rules it must follow, so a new reader can identify TurboSheet, build it from source, and evaluate its capabilities without encountering unverified claims.

## Requirements

### Requirement: Project identity and one-liner

The README SHALL state the project name ("TurboSheet") and a one-line description identifying it as a Rust-native browser automation and testing framework for Node.js. It SHALL state the current release status, including that the package is pre-release while it is unpublished.

#### Scenario: Reader understands project purpose

- **WHEN** a developer reads the first paragraph of the README
- **THEN** they can identify TurboSheet as a browser automation and testing framework
- **AND** they see the current release status rather than an implied stable release

### Requirement: Quick-start example uses only shipped APIs

The README SHALL include a code example that demonstrates launch, navigation, locator interaction, and an assertion. Every API in the example SHALL be exported by the shipped JavaScript entry point and declared in the shipped type definitions, or be explicitly labelled as planned.

#### Scenario: Example matches shipped API

- **WHEN** a developer copies the quick-start example
- **THEN** every imported symbol exists in `index.js` and `index.d.ts`
- **AND** any API that is not shipped is marked as planned in the example

### Requirement: Installation instructions match release state

The README SHALL document an installation path that works for the current release state. While the package is unpublished, build-from-source SHALL be the primary path and the README SHALL NOT present `npm install turbosheet` as a working command. Every build file referenced by the instructions SHALL exist in the repository.

#### Scenario: Source install is reproducible

- **WHEN** a contributor follows the build-from-source instructions from a clean checkout
- **THEN** the documented prerequisite, install, and native-module build commands run in order
- **AND** the resulting artifact is named in the instructions

#### Scenario: Unpublished package is not advertised

- **WHEN** `package.json` marks the package private or the package is not published
- **THEN** the README does not claim that `npm install turbosheet` succeeds

### Requirement: Feature status is evidence-backed

The README SHALL describe engine, subsystem, and feature maturity only through statuses backed by the claims ledger: a test identifier or a published measurement. A feature without evidence SHALL be marked unverified, experimental, or planned, or omitted. It SHALL NOT be described as mature, production-ready, or complete without that evidence.

#### Scenario: Maturity claim has evidence

- **WHEN** the README marks an engine or subsystem as mature or production-ready
- **THEN** the status links to the generated `STATUS.md` entry or to the test or measurement that proves it

#### Scenario: Unverified feature is labelled

- **WHEN** no test or measurement exists for a feature
- **THEN** the README labels it unverified, experimental, or planned
- **AND** the claims check does not report it as a supported capability

### Requirement: CLI reference matches the shipped CLI

The README SHALL list only `tsheet` commands that the shipped CLI accepts, or it SHALL label planned commands as planned. Each description SHALL match the current `tsheet --help` output.

#### Scenario: Documented command is accepted

- **WHEN** a reader runs a command listed as shipped in the README
- **THEN** the CLI recognizes the command
- **AND** the command's documented behaviour matches its help output

### Requirement: Architecture summary reflects actual data paths

The README architecture summary SHALL describe the components and transports that the code actually uses. It SHALL NOT claim zero-copy behaviour, absence of JSON-RPC, or comparable properties unless a test or published measurement proves the claim.

#### Scenario: Architecture claims are testable

- **WHEN** the README describes the FFI boundary, worker protocol, or serialization
- **THEN** it names the actual mechanism used by the code
- **AND** any performance or serialization claim links to evidence

### Requirement: Honest comparison context

The README SHALL compare TurboSheet with other tools using factual architectural differences. It SHALL NOT include fabricated benchmarks or unmeasured performance numbers. It SHALL state current gaps, including engine-parity limits, ecosystem size, and publishing status.

#### Scenario: Comparison has no fabricated metric

- **WHEN** the comparison section states a speed or memory advantage
- **THEN** the number comes from a published, dated benchmark in the repository
- **AND** the comparison also lists the project's current limitations

### Requirement: Build and contribution guide

The README SHALL document prerequisites, build commands, test commands, and a contribution entry point. Prerequisites SHALL match the pinned toolchain files, and the documented commands SHALL be runnable from a clean checkout.

#### Scenario: Contributor can build and test

- **WHEN** a new contributor follows the build and test instructions
- **THEN** the documented install, build, and test commands run successfully
- **AND** the README links to the contribution guide or `AGENTS.md`

### Requirement: License and project version

The README SHALL state the license declared in `package.json`, and a matching `LICENSE` file SHALL exist at the repository root. The README SHALL state the current version from `package.json` and its pre-release status.

#### Scenario: License and version resolve

- **WHEN** a reader follows the README license link
- **THEN** the linked `LICENSE` file exists and matches the license declared in `package.json`
- **AND** the stated version matches the version in `package.json`
