# Mission

Build the most trustworthy end-to-end testing framework: a browser test either
passes for the reason the test claims, or it fails. No false greens.

TurboSheet is pre-release. The test runner, CLI, reporters, and Chromium page
fixture are the working core. Everything else is feature-gated, frozen, or
planned.

## Rules

1. **Never report a broken test as passing.** Every outcome is typed and
   fail-closed. Collection errors, zero tests, worker crashes, and interrupts
   are failures.
2. **Every self-claim has evidence.** A claim links to a test, a command, or a
   published measurement. No unmeasured speed, memory, maturity, or completion
   claim.
3. **Standards before invention.** Prefer WebDriver BiDi and CDP behavior over
   proprietary protocols. Test against stock browsers.
4. **Complete, gate, or delete.** No stubs that silently succeed. A feature is
   working, explicitly experimental behind a named flag, or removed.
5. **Event-driven waits.** No fixed sleeps for dialogs, actionability, or
   navigation. Timeouts are bounded and reported.
6. **Real modules only.** Test files are imported as ES modules. No
   `fn.toString()`, no string evaluation, no `isolated-vm` for user code.

## Architecture direction

- **Rust:** protocol clients, engines, input/actionability, waiting, network,
  scheduling, artifacts, CLI, and server.
- **TypeScript:** public test API, configuration, reporters, plugins, component
  adapters, codemods, and editor tooling.

The Phase 0 boundary is three crates: `turbosheet-core`, `turbosheet-cli`, and
`turbosheet-napi`. The next boundary work extracts the runner protocol and the
engine, then splits network, artifacts, and server concerns.

## Status

[`STATUS.md`](./STATUS.md) reports meta-test coverage only, not product
completeness. [`CLAIMS.md`](./CLAIMS.md) maps public claims to evidence.
[`PROGRESS.md`](./PROGRESS.md) deliberately contains no percentage.
