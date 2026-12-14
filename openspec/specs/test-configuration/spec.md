# test-configuration Specification

## Purpose

Defines what `tsheet test` reads from `tsheet.config.*`: the merge order, the
exported helpers, how projects and `use` reach the browser, the `webServer`
lifecycle, and which execution settings decide a run.

## Requirements

### Requirement: Configuration is discovered and merged in a fixed order

`tsheet test` SHALL load `tsheet.config.{ts,mts,js,mjs,cjs}` or the
`"tsheet-config"` field of `package.json` from the working directory, and SHALL
merge values with CLI flags above environment variables above the config file
above built-in defaults.

#### Scenario: A project has a config file

- **WHEN** `tsheet test` runs in a directory containing `tsheet.config.ts`
- **THEN** the values from that file decide test discovery, workers, retries,
  timeout, reporter and projects without any CLI flag

#### Scenario: A CLI flag overrides the file

- **WHEN** the config sets `retries: 2` and the command passes `--retries 0`
- **THEN** the run uses zero retries

#### Scenario: A config value is malformed

- **WHEN** a field has the wrong type or an unknown project reference
- **THEN** the command exits non-zero and names the config file and the field
- **AND** no test is discovered or run

### Requirement: The package exports the config helpers it documents

The `turbosheet` package SHALL export `defineConfig` and `devices`, and
`tsheet init` SHALL write a config file that loads without manual edits.

#### Scenario: A generated config is loaded

- **WHEN** `tsheet init` writes `tsheet.config.ts`
- **THEN** importing that file resolves `defineConfig` and `devices` from
  `turbosheet`
- **AND** `tsheet test` runs the generated project

### Requirement: Projects run and are selectable

Every configured project SHALL run within one `tsheet test` invocation, each
result SHALL carry its project name, and `--project <name>` SHALL restrict the
run to that project.

#### Scenario: Two projects are configured

- **WHEN** the config declares `chromium` and `mobile`
- **THEN** both projects run and every result names the project that produced it

#### Scenario: An unknown project is requested

- **WHEN** `--project firefox` is passed and the config has no such project
- **THEN** the command exits non-zero and lists the configured project names

### Requirement: `use` reaches the browser context

Global and project-level `use` SHALL apply viewport, device preset, user agent,
locale, color scheme and timezone to the browser context, with project values
overriding global ones, and relative `page.goto` SHALL resolve against
`baseURL`.

#### Scenario: A device preset is used

- **WHEN** a project sets `use: { ...devices['iPhone 15'] }`
- **THEN** the page reports that viewport and user agent

#### Scenario: A relative navigation uses baseURL

- **WHEN** `baseURL` is set and a test calls `page.goto('/login')`
- **THEN** the browser navigates to the configured origin plus `/login`

### Requirement: `webServer` has a defined lifecycle

When `webServer` is configured, the command SHALL start it before the first
test, wait until its URL answers, stop it on exit, and skip startup when
`reuseExistingServer` is true and the URL already answers.

#### Scenario: The server fails to start

- **WHEN** the `webServer` command exits or its URL never answers
- **THEN** the run exits non-zero and prints the captured server output
- **AND** no test is reported as passed

#### Scenario: The suite finishes

- **WHEN** the run ends normally or is interrupted
- **THEN** the started server process is stopped

### Requirement: Configured execution settings decide the run

`testDir`, `testMatch`, `workers`, `retries`, `timeout` and `reporter` SHALL
reach the runner, and `tsheet test --help` SHALL list only options the command
implements.

#### Scenario: A configured reporter is used

- **WHEN** the config sets `reporter: 'json'`
- **THEN** the run emits JSON without a `--reporter` flag

#### Scenario: Help matches behaviour

- **WHEN** a reader runs `tsheet test --help`
- **THEN** every listed option is accepted by the command
- **AND** every advertised option that is not implemented is absent
