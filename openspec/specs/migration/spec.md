# migration Specification

## Purpose

Defines what `tsheet migrate` guarantees: which frameworks it accepts, that the
output runs and preserves the original outcomes, and which source APIs it admits
it cannot express.

## Requirements

### Requirement: Migration accepts exactly the advertised frameworks

`tsheet migrate` SHALL accept `playwright`, `cypress`, and `puppeteer`, and SHALL
reject any other framework with a non-zero exit that names the supported set. The
help text SHALL list the same set the command accepts.

#### Scenario: An unsupported framework

- **WHEN** a user runs `tsheet migrate mocha`
- **THEN** the command exits non-zero
- **AND** the message names `playwright`, `cypress`, and `puppeteer`

#### Scenario: Help matches behaviour

- **WHEN** a user reads `tsheet migrate --help`
- **THEN** every framework listed is implemented, or is not listed

### Requirement: Migrated tests run and keep their outcomes

A migrated file SHALL pass `tsheet test` and assert the same outcomes as its
source file, and the repository SHALL check in both the source and the expected
migrated file for every corpus entry.

#### Scenario: A migrated corpus entry runs

- **WHEN** `tsheet migrate playwright --dir test-migration` completes
- **THEN** each produced `.tsheet.ts` file passes `tsheet test`
- **AND** it contains the same test names and assertion count as its source

#### Scenario: The transformer cannot express a source API

- **WHEN** a source file uses an API with no TurboSheet equivalent
- **THEN** the command reports the file and the API as a blocker
- **AND** it does not silently drop the step to make the output pass

### Requirement: A dry run writes nothing

`tsheet migrate --dry-run` SHALL list the files it would rewrite and SHALL leave
the working tree unchanged.

#### Scenario: Dry run leaves no output

- **WHEN** `tsheet migrate cypress --dir test-migration --dry-run` runs
- **THEN** it prints the matched files
- **AND** no file is created or modified

### Requirement: Migration documentation makes no unbacked performance claim

Documents that describe migration SHALL NOT state a speed or memory advantage
unless a `CLAIMS.md` row points at a recorded run, and the claim checker SHALL
cover those documents.

#### Scenario: A performance adjective appears in a guide

- **WHEN** a document under `docs/` states a performance advantage
- **THEN** `scripts/check-claims.mjs` fails
- **AND** the failure names the file and the missing evidence
