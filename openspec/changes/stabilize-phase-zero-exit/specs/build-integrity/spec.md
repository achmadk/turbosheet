# Spec Delta

## ADDED Requirements

### Requirement: Closed phases point at their archive

The repository SHALL identify Phase 0 as closed and SHALL link its exit evidence
to `openspec/changes/archive/2026-12-11-phase-0-honest-spine/`.

#### Scenario: A reader follows the Phase 0 gate

- **WHEN** a reader opens the Phase 0 gate in `AUDIT.md`
- **THEN** the linked change path exists under `openspec/changes/archive/`
- **AND** the closure commit is named

### Requirement: Partial features are frozen outside the active set

Firefox/WebKit completeness and video recording SHALL live under
`openspec/frozen/` and SHALL NOT appear in `openspec list`.

#### Scenario: Listing active changes

- **WHEN** `openspec list --json` runs
- **THEN** neither frozen change appears
- **AND** `openspec/frozen/README.md` explains why each is frozen
