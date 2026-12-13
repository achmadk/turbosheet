# Migration truth

## Why

The migration story is the only place the project claims an advantage, and its
tools do not work.

`tsheet migrate playwright --dir test-migration --dry-run` fails on the repo's
own example: `Cannot read properties of undefined (reading 'Latest')`, then
`Migrated: 0, Errors: 1`. The cause is `cli/ast-transformer.js:14` calling
`ts.ScriptTarget.Latest`, and the repo's TypeScript 7.0.2 exports no
`ScriptTarget` at all. Cypress takes the same path.

Three further statements are untrue: `tsheet migrate --help` advertises
`puppeteer` while `cli/migrate.js` rejects it; `README.md` says the CLI exposes
only `test` although `migrate`, `init`, `debug`, `codegen`, `show-trace` and
`export-trace` all dispatch; and `docs/migration-guide.md` calls the engine
"high-performance", which `README.md` and `C-PERF-1` forbid and which
`scripts/check-claims.mjs` never sees because it scans only `README.md`,
`PROGRESS.md` and `package.json`.

`benchmark-harness` cannot produce its TurboSheet column while the codemod is
dead, so this change is its prerequisite.

## What Changes

- Make the AST transformer work against the TypeScript version the repo ships,
  so `migrate playwright` and `migrate cypress` rewrite their checked-in
  examples into files that pass under `tsheet test`.
- Implement the advertised `puppeteer` target, or stop advertising it.
- Grow `test-migration/` from two six-line toys into a corpus that exercises
  hooks, locators, and assertions, with expected `.tsheet.ts` output checked in.
- Remove the unmeasured performance adjective from `docs/migration-guide.md`, or
  replace it with a pointer to `BENCHMARKS.md`.
- Correct the CLI command list in `README.md`.
- Extend `scripts/check-claims.mjs` to scan `docs/`.

## Capabilities

### New Capabilities

- `migration`: what `tsheet migrate` guarantees — the frameworks it accepts, the
  output it produces, and the limits it documents.

### Modified Capabilities

None.

## Impact

- `cli/ast-transformer.js`, `cli/migrate.js`, `cli/tsheet.js` (help text).
- `test-migration/` gains real sources and expected outputs.
- `docs/migration-guide.md`, `README.md`, `CLAIMS.md`, `scripts/check-claims.mjs`.
- No runtime change to the runner or the protocol.

## Acceptance

1. `tsheet migrate playwright --dir test-migration` and the same for `cypress`
   and `puppeteer` exit 0 and write `.tsheet.ts` files.
2. Every migrated file passes `tsheet test` and asserts the same outcomes as its
   source.
3. `--dry-run` lists files and writes nothing.
4. An unknown framework exits non-zero and names the supported set.
5. `docs/` contains no performance claim that `CLAIMS.md` does not back, and
   `check-claims` fails when one is added.
