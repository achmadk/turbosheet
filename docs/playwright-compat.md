# Playwright compatibility

TurboSheet runs Playwright tests through a dependency seam, not by editing the
suite. The parity harness pins an upstream suite, installs a shim that resolves
`@playwright/test` to TurboSheet's test API, and compares both runs test by
test.

## Current result

Slice 1 is `microsoft/playwright-examples` at
`4eb82aedf58321da90332e5f7316b64d5914a6b1` (Playwright 1.45.0). Evidence is
written to `evidence/parity/playwright-examples/` once a paired run completes.

**Only the `chromium` project is compared.** The pinned config declares
`chromium`, `firefox` and `webkit`; TurboSheet ships Chromium only, so the other
projects are excluded rather than skipped. An exclusion is not parity.

No parity result is recorded yet: the Playwright side still needs its Chromium
download. The TurboSheet side now runs 15 test instances with **7 passed and 8
failed**, and every remaining failure is the same unreachable external host.

## TurboSheet-side result

Run on 2026-12-14 against the pinned checkout with the dependency seam applied:

- 4/4 `api-mocking` tests pass: lazy locator assertions, `route.fulfill({ json })`,
  `route.fulfill({ response })`, `route.fetch()` and `routeFromHAR()` work.
- 3/3 `clock` tests pass: `setFixedTime`, `install`, `pauseAt` and `fastForward`
  work through injected fake timers.
- 4/4 `boxed-steps-pom` tests now collect (the loader transpiles decorators and
  parameter properties) and 4/4 `boxed-steps` tests run.
- All 8 `boxed-steps` and `boxed-steps-pom` tests fail at the same navigation:
  `https://cloudtesting.contosotraders.com` returns
  `net::ERR_NAME_NOT_RESOLVED` on this machine. This is an environment
  dependency, not an engine gap; Playwright cannot load that host either. The
  same mechanics (decorated page object, extensionless import, `test.step`,
  `getByRole(name)`, chained locator calls) are covered offline by
  `test-config/tests/store.tsheet.ts`.

## Reproducing

```
node parity/fetch.mjs playwright-examples
node parity/verify.mjs playwright-examples
node parity/record.mjs playwright-examples
```

`record.mjs` fails when any test outcome, retry count, or test presence differs
from Playwright, unless the difference is listed in `parity/flakes.json` with a
link to the recorded Playwright attempt.
