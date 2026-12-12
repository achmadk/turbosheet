# Spec Delta

## ADDED Requirements

### Requirement: The active change list contains only work in flight

`openspec list` SHALL NOT show a change that is archived, frozen, or complete.
A change that claims completion SHALL have zero unchecked tasks and passing
acceptance evidence.

#### Scenario: A complete change is archived

- **WHEN** a change's tasks are all checked and its acceptance tests pass
- **THEN** it moves to `openspec/changes/archive/YYYY-MM-DD-<name>` and leaves the active list

### Requirement: Frozen work records its prerequisite

A change that cannot proceed SHALL live under `openspec/frozen/` and SHALL name
the prerequisite that reopens it.

#### Scenario: A frozen change is inspected

- **WHEN** a reader opens `openspec/frozen/README.md`
- **THEN** every frozen change and its reopening prerequisite are listed
