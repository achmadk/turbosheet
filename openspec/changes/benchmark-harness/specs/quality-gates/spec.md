# Spec Delta

## ADDED Requirements

### Requirement: A performance number comes from a pinned run

Any published comparison number SHALL come from a recorded run that names the
tool version, the browser revision, the machine, the date, the commit, the exact
command, and the number of repetitions, and a run that cannot be reproduced from
those fields SHALL NOT be published.

#### Scenario: A reader reruns a row

- **WHEN** a reader runs the recorded command at the recorded commit on the
  recorded machine with the recorded versions
- **THEN** they obtain a median within the published interquartile range
- **AND** the row already states the repetition count and how the spread was
  measured

#### Scenario: A number has no run behind it

- **WHEN** a document states a speed or memory advantage over another framework
- **THEN** `scripts/check-claims.mjs` fails unless a `CLAIMS.md` row points at a
  recorded run

### Requirement: A comparison claim states where it stops being true

A comparison against another framework SHALL be expressed as a crossover — fixed
startup plus per-step cost for each tool, and the step count `N*` at which the
lines meet — rather than as a single ratio, and a claim SHALL be limited to the
suite sizes above `N*`.

#### Scenario: A suite is smaller than the crossover

- **WHEN** the measured corpus contains suites below `N*` steps
- **THEN** the report says TurboSheet ties or loses on those suites
- **AND** the summary does not round that away into one average speedup

### Requirement: Different work is never reported as a ratio

Scenarios that require a browser for one tool but not another SHALL be reported
as a category difference, and a scenario corpus SHALL be authored in another
framework's shape and migrated rather than written directly in TurboSheet's.

#### Scenario: Browser-free assertions

- **WHEN** a scenario needs no browser under TurboSheet but does under
  Playwright, Cypress, or Puppeteer
- **THEN** the report lists it separately as "runs without a browser"
- **AND** no ratio is computed against a browser-backed run

#### Scenario: The corpus is written by the vendor

- **WHEN** a benchmark scenario exists only in TurboSheet form
- **THEN** it is excluded from the comparison, because the numbers would
  describe work the other tools were never asked to do
