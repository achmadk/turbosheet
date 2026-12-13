# Design

## Root cause

`cli/ast-transformer.js` requires the workspace `typescript` and calls
`ts.createSourceFile(..., ts.ScriptTarget.Latest, ...)`. The repo pins
TypeScript 7.0.2, whose package exports no `ScriptTarget`, so the property is
`undefined` and the call throws. `cli/migrate.js` catches it per file and reports
`Migrated: 0, Errors: 1`, which is why the failure looks like a file problem
instead of a toolchain problem.

The same class of breakage already forced `inPlace: true` in
`stryker.config.mjs` (`ts.parseConfigFileTextToJson is not a function`). Two
hits means we should stop assuming the compiler API is available.

## Decision

Keep the AST transform, run it on a compiler that still exposes the API:
add `npm:typescript@5` under an alias (`typescript-legacy`) as a dev dependency
and import that in `ast-transformer.js`. The rest of the repo keeps TypeScript 7.

Why not rewrite the transformer: it is 175 lines of rename-and-rewrite over a
real AST. A regex pass would be smaller but would silently corrupt code it does
not understand, which is the failure mode this change exists to remove.

Why not `ts-morph`: a large dependency for a transform we already wrote.

Revisit when TypeScript 7's API surface is documented; then the alias goes away
and this becomes a one-line import change.

## Puppeteer

`migrate.js` rejects `puppeteer` today while the help advertises it. Puppeteer
and Playwright share the same page API shape (`page.goto`, `page.locator`,
`page.click`, `page.fill`), so puppeteer support is a mapping table plus file
discovery (`.spec.js` / `.test.js` under a puppeteer marker) — not a second
transformer. If the mapping turns out larger than the playwright one, drop
`puppeteer` from the help instead; advertising it is the only unacceptable
option.

## Corpus

`test-migration/` holds source and expected output per framework:

```
test-migration/
  playwright/example.spec.ts       -> expected/example.tsheet.ts
  cypress/example.cy.js            -> expected/example.tsheet.ts
  puppeteer/example.spec.js        -> expected/example.tsheet.ts
```

The corpus covers hooks (`beforeEach` navigation), locators, text and attribute
assertions, and one case that must be reported as a blocker. Expected outputs are
checked in so a transformer regression shows as a diff, and a test runs
`tsheet test` over the migrated files.

## Docs and claims

- Delete "high-performance native engine" from `docs/migration-guide.md`. Once
  `benchmark-harness` lands, replace it with a link to `BENCHMARKS.md`, not with
  an adjective.
- `README.md` lists the commands the CLI actually dispatches.
- `scripts/check-claims.mjs` gains `docs/**/*.md` in its scan set, with the same
  rule it already applies to `README.md`: a performance word needs a `CLAIMS.md`
  row.

## Risks

- **Widening the checker may fail immediately.** `docs/` contains other prose;
  the first run will name every unbacked adjective. That is the point, but the
  fix may be larger than this change's title suggests.
- **Aliased TypeScript.** Two compilers in one repo is ugly; it is pinned, dev
  only, and documented.
- **Outcome parity for migrated tests.** A transformed file can pass while
  asserting less than its source. The corpus compares assertion counts, not just
  green results.
