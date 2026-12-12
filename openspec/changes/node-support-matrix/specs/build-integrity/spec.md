# Spec Delta

## MODIFIED Requirements

### Requirement: Supported Node versions are declared

`package.json` SHALL declare every Node LTS line still in support that the worker and corpus run on, and CI SHALL run the worker on each declared line. Supported lines SHALL be verified against Node's release schedule at the time of the change. Dropping a line SHALL be recorded as a decision, not left implicit.

#### Scenario: An unsupported Node version is visible

- **WHEN** a contributor reads `package.json`
- **THEN** `engines.node` enumerates the supported lines
- **AND** Node 18 and 20 are excluded

#### Scenario: Every declared line is tested

- **WHEN** CI runs on a pull request
- **THEN** a job matrix covers exactly the declared lines
- **AND** each entry runs the worker test suite and at least one fixture through the real CLI

#### Scenario: Dropping support is deliberate

- **WHEN** a supported line is removed from `engines.node`
- **THEN** `DECISIONS.md` records the removal, its date and the reason
