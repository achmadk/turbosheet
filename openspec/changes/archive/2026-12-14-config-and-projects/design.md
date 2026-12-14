# Design

## Context

`cli/config.js` already describes the shape of a config file, but nothing
imports it. `cli/tsheet.js` spawns the Rust binary with the argv it received,
and `crates/turbosheet-cli/src/main.rs` parses only `--reporter`, `--workers`,
`--retries` and `--timeout`. `cli/init.js` prints a stub instead of writing the
config it describes, and `defineConfig` is not exported anywhere.

Two constraints shape the solution: Chromium is the only browser, and the
worker entry is still not published with the npm package. Configuration can be
made correct inside a checkout without solving release packaging.

## Decision: JavaScript resolves the config, Rust executes one project per spawn

```
tsheet test [args]
   │
   ├─ resolve config file ──▶ merge CLI > env > file > defaults
   ├─ validate, expand projects, apply --project
   ├─ start webServer (once)
   │
   ├─ for each selected project:
   │     spawn target/{debug,release}/tsheet test <patterns>
   │       --project <name> --reporter <r> --workers <n> ...
   │       env: TURBOSHEET_PROJECT, TURBOSHEET_USE=<json>
   │
   ├─ merge JSON results (one document, one project per result)
   ├─ stop webServer
   └─ exit non-zero if any project failed
```

Why JavaScript owns resolution: config files are TypeScript or ESM and may call
`defineConfig`; evaluating them in Rust would mean embedding a JS runtime. The
CLI already owns the child process, the reporter choice and the exit status.

Why one Rust process per project: `use` becomes browser-context state, and the
worker has no per-plan options channel today. Passing it through the environment
at spawn time is a one-line read in the fixture layer, while threading context
options through the plan protocol would touch collection, IPC and every worker.
The cost is sequential projects and a reporter merge, both contained in the
wrapper.

Why not one run for everything: Playwright's default reporter output and JSON
document are per-run. Merging in JS keeps Rust unchanged except for a project
label.

## Config discovery and merging

Candidates, first match wins:

1. `tsheet.config.ts`, `.mts`, `.js`, `.mjs`, `.cjs`
2. `package.json` `"tsheet-config"`

Precedence for every scalar: CLI flag > `TSHEET_*` environment variable > config
file > built-in default. `testDir`, `testMatch`, `workers`, `retries`, `timeout`,
`reporter`, `projects`, `use` and `webServer` all follow it.

Loading:

- `.cjs` is `require`d. `.js`/`.mjs` are `import()`ed so ESM and
  `"type": "module"` projects behave naturally.
- `.ts` is stripped with `module.stripTypeScriptTypes`, written to a temporary
  `.mjs` file next to the config, imported, then removed. Writing next to the
  config lets bare imports such as `turbosheet` resolve from the project's
  `node_modules`; a `data:` URL would not.
- When `stripTypeScriptTypes` is unavailable (Node < 22.13), fail naming the
  Node version and suggesting `.mjs`; do not silently ignore the file.
- No config file means defaults, not an error.

Validation is a small hand-written schema in `cli/config.js`: known keys, types,
non-empty strings, unique project names, reporter string or string array. Any
failure exits non-zero naming the file and field before discovery or browser
launch.

`defineConfig` is an identity function with a typed `UserConfig`; `devices`
re-exports the native descriptor list. Both are added to root `index.js` and
`index.d.ts`, which also fixes the config `init` writes.

## Projects and `use`

- No projects means one project named `default` using the global `use`.
- A project is `{ name, use?, retries?, timeout? }`; its `use` shallow-merges
  over the global `use`, so `{ ...devices['iPhone 15'], locale: 'de-DE' }`
  keeps the device fields and overrides the locale.
- `--project <name>` filters after validation; an unknown name exits non-zero
  and lists the configured names.
- The selected project's `use` is serialized into `TURBOSHEET_USE`. The worker
  reads it in `browser.ts`/`fixtures.ts` and passes `ContextOptions`:
  `viewport`, `deviceScaleFactor`, `userAgent`, `locale`, `colorScheme`,
  `timezoneId`.
- `baseURL` reaches the worker the same way. The `page` fixture wraps the native
  page and resolves a relative `goto(path)` with `new URL(path, baseURL)`;
  absolute URLs pass through untouched. Other methods forward unchanged.
- `hasTouch` and `isMobile` are not in `ContextOptions`; they are ignored and
  recorded as a limitation rather than pretending the device is exact.

`--project` is added to the Rust parser and threaded to collection so every
plan and result is stamped. Nothing else about projects lives in Rust.

## Reporters

- `list` runs per project and streams with a project heading.
- `json` captures each run's document and merges `results`, adding count fields
  in `summary`; the merged document is printed once.
- `html` and `junit` write a single output path, so more than one project is
  rejected with an error naming `json`/`list`. Silently overwriting the report
  of an earlier project would be a false green.
- Exit status is non-zero if any project fails, times out or is interrupted.

## `webServer`

```ts
webServer?: {
  command: string;
  url: string;
  timeout?: number;              // default 60_000
  reuseExistingServer?: boolean; // default !process.env.CI
  env?: Record<string, string>;
}
```

Start once before the first project: spawn the command in its own process group,
inherit stdio into a bounded buffer, poll `url` every 100 ms until it answers or
the timeout expires. If `reuseExistingServer` is set and the URL already
answers, start nothing. On failure, print the captured output and exit before
any test runs. On success or failure, terminate the group (POSIX `kill(-pid)`,
Windows `taskkill /T /F`) and also on `SIGINT`/`SIGTERM`.

## CLI surface

`runTest` becomes:

1. resolve and validate config
2. select projects and reporter
3. start the server
4. loop projects, collecting exit codes
5. stop the server in `finally`
6. print merged output, exit with the worst status

The help text is generated from the supported-flag table. `--project` is added;
`--grep`, `--shard`, `--headed`, `--browser`, `--output` and
`--update-snapshots` are removed until they exist. `showTestHelp` and
`showHelp` share one list.

`init` calls `initProject`, writes `tsheet.config.ts` with the now-real
`defineConfig`, refuses to overwrite an existing config, and prints the next
command.

## Risks

- **Experimental TS stripping.** `stripTypeScriptTypes` can change shape between
  Node minors. Pin the supported floor, test the temp-file path, and keep the
  `.mjs` fallback documented.
- **Sequential projects.** Two projects do not run in parallel, so wall-clock
  time doubles. Acceptable while `workers` is per project; parallel projects are
  a later scheduling change.
- **Reporter merge.** JSON `summary` fields must stay in sync with the Rust
  reporter. A fixture of both single- and multi-project output guards this.
- **Reporters rejected for multiple projects.** HTML/JUnit users get an error
  rather than a partial report. That is deliberate; per-project output paths are
  future work.
- **Process control.** Killing a detached group differs on Windows CI; the
  fixture-project test runs on all six targets before this is trusted.
- **Config side effects.** Evaluating a config can start servers or touch the
  network; `webServer` stays the only sanctioned process, and the temp file is
  removed in `finally`.
- **Published runner.** This design still assumes a workspace checkout for the
  worker entry; packaging is P6 and out of scope.

## Verification hooks

- A `test-config/` fixture project with two projects, a config file, a
  `webServer` that serves one page, and tests asserting viewport, user agent and
  relative navigation.
- Unit tests for precedence, validation and project selection in
  `__test__/config.spec.ts`.
- A multi-project JSON fixture proving one document with both project names.
