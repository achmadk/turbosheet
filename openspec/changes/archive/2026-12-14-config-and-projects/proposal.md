# Config and projects

## Why

`tsheet test` has no configuration path. `cli/config.js` defines a
`ConfigLoader` with defaults, environment overrides and a config-file reader,
but nothing imports it. `cli/tsheet.js` forwards argv straight to the Rust
binary, whose parser accepts exactly `--reporter`, `--workers`, `--retries` and
`--timeout`. A project cannot declare its test directory, projects, device, or
base URL, and `tsheet test --project=chromium` exits on an unknown option.

The result is that the runner's documented surface is larger than its real one:
`showHelp` advertises `--grep`, `--shard`, `--headed`, `--browser`, `--output`,
`--project` and `--update-snapshots`, while `showTestHelp` omits them and Rust
rejects them. `tsheet init` prints "Full init implementation requires template
files" and writes nothing, and the config it would write imports `defineConfig`
from a package that never exports it.

This change is row 5 of the roadmap and the gate for two other changes:
`playwright-parity-suites` cannot run a pinned Playwright config without
configuration, projects and a project filter, and `sharding-and-merge` has
nothing to shard without projects.

## What Changes

- Implement configuration discovery and precedence: `tsheet.config.{ts,mts,js,mjs,cjs}`,
  then `package.json` `"tsheet-config"`; CLI flag overrides environment, which
  overrides the file, which overrides defaults.
- Export `defineConfig` (identity, typed) and `devices` from `turbosheet`, so a
  config file can import what `init` writes.
- Load TypeScript configs without adding a runtime dependency, and fail with the
  file and field named when a value is malformed.
- Run every configured project in one `tsheet test` invocation, set the project
  name on each result, and implement `--project <name>` to select one.
- Apply `use` to browser contexts: viewport, device preset, user agent, locale,
  color scheme, timezone and `baseURL`; a project's `use` overrides the global
  one. Relative `page.goto` resolves against `baseURL`.
- Start `webServer` before the runner, wait for its URL, stop it on exit, and
  honour `reuseExistingServer`.
- Feed `testDir`, `testMatch`, `workers`, `retries`, `timeout` and `reporter`
  from the resolved config into the existing Rust flags.
- Make `tsheet init` write the config it describes.
- Make help list only flags that are implemented (or implement the rest).

## Capabilities

### New Capabilities

- `test-configuration`: how `tsheet test` resolves its config file, projects,
  `use`, `webServer` and CLI overrides, and what it guarantees about them.

### Modified Capabilities

None.

## Acceptance

1. A project containing `tsheet.config.ts` runs `tsheet test` without flags and
   uses that file; precedence is CLI > environment > file > defaults, and an
   invalid value exits non-zero naming the file and field.
2. `import { defineConfig, devices } from 'turbosheet'` type-checks, and a config
   written by `tsheet init` loads without edits.
3. A config with two projects runs both in one invocation, each result carries
   its project name, `--project` selects one, and an unknown name exits non-zero
   listing the configured names.
4. Global `use` and project `use` reach the browser context: viewport, device
   preset, locale, color scheme and timezone are observable from the page, with
   project values winning; a relative `page.goto('/x')` resolves against
   `baseURL`.
5. `webServer` starts before the first test, the suite reaches its URL, the
   process is stopped on success and on failure, `reuseExistingServer` skips
   startup when the URL already answers, and startup failure prints the server
   log and exits non-zero.
6. `testDir` and `testMatch` decide which files run, and configured `workers`,
   `retries`, `timeout` and `reporter` change the run accordingly.
7. Help lists only implemented flags; each advertised flag either works or is
   removed.
8. A configured fixture project is checked in and `vp test` exercises the
   acceptance cases above without a network dependency.

## Impact

- `cli/config.js` becomes the implementation rather than dead code;
  `cli/tsheet.js` resolves config before spawning Rust and owns `webServer`.
- `packages/test/src/browser.ts` and `fixtures.ts` accept context options.
- Root `index.js`/`index.d.ts` export `defineConfig` and `devices`.
- `crates/turbosheet-cli/src/main.rs` accepts `--project` (and only reports what
  it actually supports); `crates/turbosheet-runner` sets the project on plans
  and results.
- New fixture project under `test-config/`.
- Depends on `extract-runner-protocol` (archived); does not need sharding,
  Firefox, or `webServer` beyond one local command.

## Out of scope

- `--grep`, `--shard`, `--headed`, `--browser` and `--update-snapshots`:
  removed from help rather than implemented here.
- Per-project browsers other than Chromium; Firefox and WebKit stay frozen.
- Parallel projects, project dependencies and project-level sharding.
- Publishing the worker entry with the npm package; `tsheet test` still requires
  a workspace checkout (release work, P6).
