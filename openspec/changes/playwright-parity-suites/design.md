# Design

## Context

`playwright-parity-suites` proposes three pinned upstream suites. This design
stages delivery and narrows the first executable slice to one suite, because two
hard prerequisites are missing from the repository:

- `tsheet test` never reads `tsheet.config.ts`. `cli/config.js` defines
  `ConfigLoader`, but nothing imports it; `cli/tsheet.js` forwards argv to the
  Rust binary, whose parser accepts only `--reporter`, `--workers`, `--retries`
  and `--timeout`.
- The checked-in `turbosheet.darwin-x64.node` predates `Locator.fill` in
  `crates/turbosheet-napi/src/locator.rs`. A migrated or ported test cannot type
  until the binding is rebuilt.

Running three monorepo suites before those land would produce a harness that can
only report setup failures, which is the opposite of a parity measure.

## Decision: one suite, one seam, staged

Slice 1 pins `microsoft/playwright-examples` at
`4eb82aedf58321da90332e5f7316b64d5914a6b1` (Playwright 1.45.0 per its
lockfile). It is four spec files, one config, no `webServer`, and it exercises
`defineConfig`, `devices`, projects, `page.route`, `page.clock`, `test.step` and
web-first assertions. The astro (`test.extend`) and sveltekit (`webServer`, SSR)
suites are deferred to later slices.

The seam is the suite's `package.json`. The harness rewrites
`"@playwright/test": "^1.45.0"` to a tarball of its own shim package and runs
`npm install --no-package-lock`, so neither the lockfile nor any test file
changes. The shim re-exports `@turbosheet/test` (`test`, `expect`, `describe`,
hooks) plus `defineConfig` (identity) and `devices` (from `turbosheet`).

Why not edit imports: acceptance requires test files to stay byte-identical.
Why not `NODE_PATH` or a resolver hook: invisible in the checkout and impossible
to verify with `git diff`. Why not a published alias: no such version exists.

This makes a Playwright-shaped export a prerequisite: `defineConfig` does not
exist anywhere today (only as generated text in `cli/init.js`), and
`@turbosheet/test` does not re-export `devices`.

## Running both sides

The pinned config declares chromium, firefox and webkit; TurboSheet ships
Chromium only. Both sides therefore run with the same project filter:

```
npx playwright test --project=chromium --reporter=json
tsheet test --project=chromium --reporter=json
```

`--project` is rejected by the Rust parser today, so this command cannot start
until `config-and-projects` adds it. The harness does not parse config itself.

## Harness layout

```
parity/
  suites.json          repo, commit, dir, seam file, commands, project filter
  fetch.mjs            git fetch --depth 1 <sha>, checkout FETCH_HEAD, assert HEAD
  verify.mjs           git tree vs working tree for tests/ and config
  shim/package.json    name @playwright/test, exports -> @turbosheet/test
  prepare.mjs          npm ci, pack shim, rewrite package.json, install --no-package-lock
  run.mjs              both runs, timeouts, raw JSON into evidence
  compare.mjs          normalize both formats, per-test diff
  flakes.json          upstream-flake allowlist with evidence link
  record.mjs           evidence dir, versions, machine, commands
```

Plain Node scripts, not vitest, so the harness runs without the workspace and
the same code can run in CI.

## Comparison contract

Normalize to one row per `(project, file, suite path, test title)`:

```
{ key, playwright: { outcome, retries }, turbosheet: { outcome, retries }, error? }
```

Playwright `expected | unexpected | skipped | flaky` maps onto TurboSheet
`passed | failed | skipped | flaky | expectedFailure`. Skipped only equals
skipped with the same reason; an unported test must not turn into a skip. A key
missing on either side is a diff. Any diff fails the run unless the exact
key and observed outcomes are listed in `flakes.json` with a link to the recorded
Playwright attempt.

## Evidence

`evidence/parity/<suite>/<YYYY-MM-DD>/` holds `suite.json` (repo, commit,
project filter), `versions.json` (Playwright npm version, TurboSheet version,
Node, OS), `playwright.json`, `turbosheet.json`, `diff.json` (empty when parity
holds) and `command.txt`. Only the latest run is committed; older directories
are replaced.

## Suite 1 capability gaps

Discovered by reading the pinned specs, not by guessing:

| Playwright API                                           | TurboSheet today                                                                            | Test affected            |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------ |
| `page.route` + `route.fulfill`                           | `route`/`fulfill` exist; `fulfill` takes `{status,headers,body}` only, no `json`/`response` | 3 of 4 api-mocking tests |
| `route.fetch()`                                          | missing from `JsRoute`                                                                      | 1 api-mocking test       |
| `page.routeFromHAR`                                      | missing                                                                                     | 2 api-mocking tests      |
| `page.clock.setFixedTime/install/pauseAt/fastForward`    | missing                                                                                     | 3 clock tests            |
| `test.step`, `test.describe`, `getByText`, `getByTestId` | present                                                                                     | boxed-steps tests        |
| web-first `expect(locator)`                              | implemented in Rust, absent from the checked-in binary                                      | every assertion          |

## Blocked prerequisites

| #   | Prerequisite                                                                 | Owner                                              | Why slice 1 needs it                            |
| --- | ---------------------------------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------- |
| P1  | config discovery and TS loading, `defineConfig`, projects/`use`, `--project` | `config-and-projects` (row 5, proposed 2026-12-13) | the suite's config is the input to both runs    |
| P2  | rebuild the native binding from current Rust                                 | build/infra, no change yet                         | the checked-in binary fails on the first `fill` |
| P3  | `route.fulfill({json})`, `route.fetch()`, `routeFromHAR`, `page.clock.*`     | engine, Phase 2 or this change                     | api-mocking and clock specs                     |
| P4  | Firefox/WebKit, or a recorded chromium-only exclusion                        | frozen P3                                          | the config declares three projects              |

P1 and P2 are hard blockers. P3 is what the harness is supposed to reveal. P4 is
handled by the project filter and a line in `docs/playwright-compat.md`.

## Risks

- **Network in CI.** Fetching a SHA and running `npm ci` needs the network;
  cache the checkout and registry, and fail loudly instead of falling back to a
  branch.
- **Reporter format drift.** Playwright's JSON reporter is not a contract. Pin
  Playwright 1.45.0 and check a captured fixture of both formats into `parity/`.
- **The seam hides source incompatibility.** Parity here means runtime
  behaviour with a dependency alias, not that imports are compatible. The
  compatibility doc must say so.
- **The HAR test mutates its fixture.** `routeFromHAR(..., {update:true})`
  rewrites `hars/fruits.har`. Verify the tree after the run as well as before.
- **External demo site.** `demo.playwright.dev` belongs to Microsoft; an outage
  fails both sides. The comparator must report environment failure separately
  from a parity diff.
- **First green may be large.** If the engine work exceeds this change, leave
  the acceptance red and record the diff; do not archive.

## Open questions

- Re-pinning policy: never move a suite except in its own change, so evidence
  stays comparable. The two deferred suites join `suites.json` in their own
  slices, not by editing this pin.
