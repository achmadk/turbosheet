# Tasks

## 1. Configuration resolution

- [x] 1.1 Implement `cli/config.js` discovery: `tsheet.config.{ts,mts,js,mjs,cjs}` then `package.json` `"tsheet-config"`, first match wins, defaults when none exists
- [x] 1.2 Load `.cjs` with `require` and `.js`/`.mjs` with `import()`; load `.ts` by stripping types with `module.stripTypeScriptTypes` into a temporary sibling `.mjs`, then remove it in `finally`
- [x] 1.3 Fail with the Node version and an `.mjs` suggestion when type stripping is unavailable; never ignore a config file silently
- [x] 1.4 Add a small schema check: known keys, types, non-empty strings, unique project names; a failure exits non-zero naming the file and field before discovery
- [x] 1.5 Apply precedence CLI > `TSHEET_*` env > file > defaults for `testDir`, `testMatch`, `workers`, `retries`, `timeout`, `reporter`, `projects`, `use`
- [x] 1.6 Export `defineConfig` and `devices` from root `index.js` and `index.d.ts`; make the types match the accepted config
- [x] 1.7 Add `__test__/config.spec.ts` covering precedence, a malformed field, a missing file, and a `.ts` config that imports `defineConfig`

## 2. Projects and `use`

- [x] 2.1 Expand config into projects: one `default` project when none are declared; merge project `use` over global `use`; honour project `retries`/`timeout`
- [x] 2.2 Implement `--project <name>` filtering in the CLI; an unknown name exits non-zero listing configured names
- [x] 2.3 Accept `--project` in the Rust parser and thread it to collection so every plan and result carries the project name
- [x] 2.4 Read `TURBOSHEET_USE` in the fixture/browser layer and pass viewport, deviceScaleFactor, userAgent, locale, colorScheme and timezoneId to `newContext`
- [x] 2.5 Resolve a device preset from `devices` before serialization; document that `hasTouch`/`isMobile` are not applied
- [x] 2.6 Wrap the built-in `page` fixture so a relative `goto('/x')` resolves against `baseURL` and absolute URLs pass through
- [x] 2.7 Test two projects in one command: results name both, `--project` selects one, viewport and user agent are observable, relative navigation hits the configured origin

## 3. Execution settings and reports

- [x] 3.1 Run selected projects sequentially, aggregate exit codes, and stop at the first configuration-level failure
- [x] 3.2 Map `testDir`/`testMatch` to discovery patterns when no explicit path is given
- [x] 3.3 Pass configured `workers`, `retries`, `timeout` and `reporter` to each run, with CLI values winning
- [x] 3.4 Merge `json` reports into one document whose results carry project names and whose summary counts are consistent; stream `list` with a project heading
- [x] 3.5 Reject `html`/`junit` for more than one project with an error naming `json`/`list`; allow them for a single project
- [x] 3.6 Add fixtures for single-project and multi-project JSON output and assert the merge

## 4. `webServer`

- [x] 4.1 Spawn the configured command in its own process group, capture bounded output, and poll `url` every 100 ms up to the timeout
- [x] 4.2 Honour `reuseExistingServer` (default `!CI`): skip startup when the URL already answers
- [x] 4.3 Stop the server on success, failure, `SIGINT` and `SIGTERM`; print captured output when startup fails and run no tests
- [x] 4.4 Test the happy path, an already-running URL, and a command that exits immediately; assert teardown in all three

## 5. CLI and `init`

- [x] 5.1 Generate `tsheet test --help` from one supported-flag table; add `--project`, remove `--grep`, `--shard`, `--headed`, `--browser`, `--output` and `--update-snapshots`
- [x] 5.2 Make `showHelp` and `showTestHelp` share that table so they cannot drift
- [x] 5.3 Make `runInit` call `initProject`, write `tsheet.config.ts` with a real `defineConfig`, refuse to overwrite an existing config, and print the next command
- [x] 5.4 Add a test that the generated config loads and that a second `init` fails without writing

## 6. Fixture project and verification

- [x] 6.1 Add `test-config/` with a two-project `tsheet.config.ts`, a `webServer` script serving one page, and tests for projects, `use`, `baseURL` and `webServer`
- [x] 6.2 Run `vp test` and prove the fixture project passes through the CLI, not only through unit tests
- [x] 6.3 Run `cargo fmt`, `cargo clippy --workspace --all-targets --all-features -D warnings`, `cargo test --workspace`
- [x] 6.4 Run `vp check`, `node scripts/check-claims.mjs`, `node scripts/generate-status.mjs --check`, `openspec validate --all`
- [x] 6.5 Set ROADMAP row 5 to `active` while implementing and archive only after the acceptance list passes; note that `playwright-parity-suites` becomes unblocked
