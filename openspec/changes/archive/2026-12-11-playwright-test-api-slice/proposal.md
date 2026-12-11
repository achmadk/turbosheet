# Proposal

## Why

`@turbosheet/test` already runs real ES modules, fixtures, hooks, retries, and
typed outcomes, but a Playwright suite still fails at import: there is no
`expect`, no `test.step`, no `test.info`, and no annotations. That makes the
"change the import and run" migration story untestable and leaves the public
API surface unproven.

This slice closes the smallest gap that proves the API direction. It does not
touch the browser engine; it builds the user-facing layer on primitives the
engine already exposes.

## What Changes

- Export `expect` from `@turbosheet/test`.
  - Web-first matchers on a native page or locator delegate to the existing
    `JsExpect` engine (polling, timeout, `not`).
  - Value matchers (`toBe`, `toEqual`, `toContain`, `toThrow`, `toMatch`,
    `toBeTruthy`, `toBeFalsy`) run in TypeScript and throw on mismatch.
  - A mismatch throws; it never returns a passing result.
- Add `test.step(title, body)`: steps run inline, nest, record duration, and
  rethrow failures so the test still fails.
- Add `test.info()` with `title`, `titlePath`, `retry`, `workerIndex`, and a
  mutable `annotations` array. Calling it outside a running test throws.
- Accept the Playwright annotation option form:
  `test("name", { annotation: { type, description } }, fn)`.
- Carry `steps` and `annotations` on `TestResult` (optional fields with serde
  defaults, so an older worker payload still parses) and render them in the
  JSON and HTML reporters.
- Add meta fixtures that prove a passing matcher, a failing matcher, nested
  steps, and annotations through the real CLI and every reporter.
- Add `CLAIMS.md` rows for the new public API with test evidence.

**Out of scope, named so they are not silently stubbed:** `test.step.skip`,
`test.info().attach()` and `outputPath`, `expect.configure/soft/poll`,
`toMatchAriaSnapshot`, projects, config files, and fixture scopes beyond the
existing `test`/`worker` pair.

## Capabilities

### New Capabilities

- `test-api`: The user-facing test and assertion surface — `expect` dispatch to
  engine or value matchers, `test.step`, `test.info`, annotations, and how that
  data reaches reporters.

### Modified Capabilities

None. The eight outcome values and the worker frame contract do not change;
`steps` and `annotations` are additive optional fields.

## Acceptance

The change is complete only when all of these pass in CI:

1. A fixture using real imports and closures calls `test.step`, `test.info`,
   `expect` on a locator, and `expect` on a value; the run reports `passed`.
2. A fixture whose `expect` fails reports `failed` with the expected and actual
   values in the error, in every reporter, with a non-zero exit.
3. Nested steps appear in the JSON report in order with durations; a failing
   step carries its error and the test outcome is `failed`.
4. Annotations added by option and by `test.info().annotations.push()` appear
   in the JSON and HTML reports.
5. A `TestResult` with `steps`/`annotations` round-trips between TypeScript and
   Rust, and a result without those fields still decodes.
6. The existing 65-fixture corpus still reports its 84 asserted results.
7. `cargo fmt --check`, core/CLI clippy, `cargo test -p turbosheet-core`,
   `vp check`, `vp test`, `node scripts/check-claims.mjs`, and
   `node scripts/generate-status.mjs --check` pass.

## Impact

- TypeScript: `packages/test/src/{index,protocol,runner,registry}.ts` plus new
  `expect`, `step`, and `info` modules.
- Rust: `crates/turbosheet-core/src/result.rs` (additive fields) and the JSON
  and HTML reporters.
- Meta corpus: new fixtures and expected outcomes under `meta/`.
- Claims: new `CLAIMS.md` rows; `STATUS.md` regenerated.
- No engine, CLI-flag, or protocol-version change.
