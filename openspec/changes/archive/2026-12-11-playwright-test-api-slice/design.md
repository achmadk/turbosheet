# Design

## Context

See `proposal.md` for motivation and `specs/test-api/spec.md` for the contract.
The relevant current state: `@turbosheet/test` exports `test`, `describe`, hooks,
and fixture scoping from `packages/test/src/index.ts`, and the runner
(`runner.ts`) executes live function objects and returns one `TestResult` per
plan. The native package already exposes a polling `JsExpect` over CDP for page
and locator targets, but it accepts no primitive values and is not imported by
the test package.

## Goals / Non-Goals

**Goals:**

- One `expect` users import from `@turbosheet/test`, with web-first and value
  matchers behaving as one API.
- Step and annotation data carried end to end without a protocol version bump.
- Failure messages close enough to Playwright's for migration.

**Non-Goals:**

- No engine, CLI, or protocol behavior change.
- No config-file plumbing for matcher timeouts; the engine default applies.
- No snapshot, soft, or polling assertion variants.

## Decisions

### D1: TypeScript owns the public `expect`; the native matcher stays the engine primitive

`packages/test/src/expect/` exports `expect`, which dispatches:

- target is a native page or locator → call the existing native `expect`
  (`JsExpect`) and return its promise;
- anything else → run a synchronous value matcher and throw on mismatch.

Alternative rejected: widen native `expect` to accept primitives. That would put
JS equality, diff formatting, and sync semantics behind an async N-API call for
no gain, and would still need the TS name to match Playwright's import.

The root `turbosheet` package keeps its native `expect` export for library use.
The two are documented as different entry points; `@turbosheet/test` is the one a
test file imports.

### D2: Dispatch by duck typing, mirroring the native check

A target is web-first when it has `selector` and `page_id`, or `browser_id`,
`context_id`, and `page_id`. This is exactly what `#[napi] expect` accepts, so
there is one rule on both sides. A plain object that happens to carry those keys
is treated as a target; that is acceptable and documented in the matcher module.
No `instanceof` check, because the native classes cross the N-API boundary.

### D3: Minimal structural equality

`toEqual` compares arrays by length and index, plain objects by own enumerable
keys, `Date` by time, `RegExp` by source and flags, and `NaN` as equal to `NaN`.
It tracks visited pairs in a `WeakMap` so cyclic structures do not overflow.
Class instances compare by identity unless their prototype is `Object`.

Alternative rejected: add a deep-equal dependency. The slice needs one function
and the repo has no such dependency today.

### D4: One step stack per worker, not `AsyncLocalStorage`

`test.step` pushes onto a module-level stack that the runner resets before each
test and drains in a `finally`. Workers execute one plan at a time, so a single
stack is correct and cheaper than `AsyncLocalStorage`. Two concurrent `test.step`
calls inside one test would interleave; tests await their steps, and the
limitation is documented in the module header.

Steps record `{ title, category: "test.step", durationMs, error?, steps }` and
rethrow after recording.

### D5: Info is set by the runner, read by the test

`executePlan` calls `runWithInfo(info, fn)`; `test.info()` throws when no info is
current. `info.annotations` is the same array object that is copied onto the
result in `finally`, so pushes during the test are visible without a second API.

The option form `test("name", { annotation: { type, description } }, fn)` is
normalized in `registry.ts` into the definition's annotations; `executePlan`
seeds `info.annotations` with them.

### D6: Keep protocol version 1 and add optional fields

`TestResult` gains `steps: TestStep[]` and `annotations: TestAnnotation[]` on
both sides, with `#[serde(default)]` and TypeScript defaults. Old payloads
decode; both ends ship together, so a version bump would reject stderr-only
mismatches for no compatibility benefit. A round-trip test covers a full result
and a minimal one.

### D7: Reporters change only where the data is rendered

JSON adds the two fields as-is. HTML renders an annotation line per test and a
nested step list with durations and error text. Terminal output is unchanged to
keep the slice small; annotations there would need layout work and no acceptance
criterion asks for it.

### D8: Failure text follows Playwright's shape

Value matchers throw `Expected: <value>\nReceived: <value>` (plus a matcher name
line) instead of a custom format, so existing expectations and docs transfer.

## Risks / Trade-offs

- **Web-first tests need the built native module.** Unit tests in a clean
  checkout cover value matchers only; the meta fixture runs against Chromium in
  the corpus job. Mitigation: keep value-matcher tests dependency-free and run
  the web-first fixture in the existing browser job.
- **Step stack leaks if a test aborts abnormally.** Mitigation: reset the stack
  and clear info in `executePlan`'s `finally`, and assert a clean stack at the
  start of every plan.
- **Optional protocol fields can be forgotten by a future worker.** Mitigation:
  a TypeScript and a Rust fixture assert both the populated and the minimal
  payload.
- **`toEqual` scope is intentionally narrow.** Maps, Sets, and typed arrays
  compare by identity. Mitigation: document it in the matcher error text and
  revisit only when a real suite needs it.

## Migration Plan

Additive: no existing export or result field changes meaning. Rollback is
reverting the new exports and leaving the optional fields unpopulated.

## Open Questions

None. Matcher timeouts use the engine default until config loading exists.
