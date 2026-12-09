# Deliberately malformed spec fixture

This file exists only to prove that `scripts/check-spec-structure.mjs` fails on
a spec without a `## Purpose` section. It is not an OpenSpec capability and
must never be moved under `openspec/specs/`.

## Requirements

### Requirement: Fixture is structurally invalid

This requirement exists so the fixture is invalid for exactly one reason: the
missing Purpose section.

#### Scenario: Checker reports the missing section

- **WHEN** the structure checker runs against this file
- **THEN** it reports the missing `## Purpose` section
- **AND** the checker exits non-zero
