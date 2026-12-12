# Spec Delta

## ADDED Requirements

### Requirement: Engine behaviour is tested on every pull request

CI SHALL run the browser fixtures through the real CLI and SHALL fail when a
recorded outcome changes.

#### Scenario: An engine regression turns CI red

- **WHEN** a change breaks a browser fixture outcome
- **THEN** the browser job fails and names the fixture and the expected outcome

### Requirement: Warning and lint policy is enforced or recorded

The repository SHALL either fail on a lint warning or record the accepted
warnings in the claims ledger with a date and reason. `unwrap_used` and
`expect_used` SHALL be denied in `turbosheet-core` and `turbosheet-cli`.

#### Scenario: A new unwrap fails the build

- **WHEN** a non-test `unwrap()` is added to `turbosheet-core`
- **THEN** clippy fails the check job

### Requirement: Supported Node versions are declared

`package.json` SHALL declare the Node LTS lines the worker and corpus run on.

#### Scenario: An unsupported Node version is visible

- **WHEN** a contributor reads `package.json`
- **THEN** `engines.node` states the supported lines
