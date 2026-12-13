<h1 align="center">TurboSheet</h1>

<p align="center">
  Browser automation and a test runner for Node.js, written in Rust.
</p>

TurboSheet is pre-release (`v0.1.0`). The API can change before `v1.0.0`.
Public claims are tracked in [CLAIMS.md](./CLAIMS.md), and measured status is in
[STATUS.md](./STATUS.md).

---

## What works today

| Area                                             | Status                                                                                                                      | Evidence                                                               |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Test runner                                      | Implemented for the outcomes, hooks, modifiers, collection failures, retries, and worker crashes covered by the meta corpus | [STATUS.md](./STATUS.md), `crates/turbosheet-cli/tests/meta_corpus.rs` |
| CLI                                              | `tsheet test`, `tsheet --help`, `tsheet --version`                                                                          | `crates/turbosheet-cli/tests/cli.rs`                                   |
| Reporters                                        | list, line, dot, JSON, JUnit, HTML, GitHub annotations                                                                      | `every_reporter_renders_the_corpus`                                    |
| Chromium page fixture                            | Source implementation; requires a native build and a local Chromium binary                                                  | `packages/test/src/browser.ts`, `crates/turbosheet-napi`               |
| Firefox, WebKit, component, trace, visual, video | Feature-gated or experimental source; not part of the verified test path                                                    | `crates/turbosheet-napi/Cargo.toml`                                    |

The test runner is verified by running the real `tsheet` binary against the
fixtures in `meta/fixtures/`. It imports real ES modules; it does not serialize
functions or evaluate test bodies as strings.

## Requirements

- The Rust toolchain pinned in `rust-toolchain.toml`
- The Node.js version pinned in `.node-version`
- pnpm `12.28.0` (pinned in `package.json`)

## Build

```bash
pnpm install

# Generate the injected JavaScript payloads used by the native build.
pnpm run build:js

# Pure-Rust core and CLI; no browser or Node native module required.
cargo build --offline -p turbosheet-core -p turbosheet-cli
```

The CLI is then at `target/debug/tsheet`.

To build the native Node module (needed by the browser fixtures):

```bash
pnpm run build:debug
```

That command needs `js/dist` from `pnpm run build:js`, a Chromium binary, and
platform build tools.

## Write tests

A test file imports the worker API and registers live functions:

```typescript
// tests/example.tsheet.ts
import { describe, test } from "../packages/test/src/index.ts";

describe("example", () => {
  test("adds", () => {
    if (1 + 1 !== 2) throw new Error("addition broke");
  });

  test.skip("not ready", () => {});
});
```

Run it:

```bash
target/debug/tsheet test tests/example.tsheet.ts
target/debug/tsheet test tests/ --reporter json
```

`tsheet test` accepts file paths, directories, and globs. Options:

```
--reporter <name>   list, line, dot, json, junit, html, github (default: list)
--workers <n>       Worker processes (default: 1)
--retries <n>       Retry failed tests n times (default: 0)
--timeout <ms>      Per-test timeout (default: 30000)
```

Supported test modifiers are `only`, `skip`, `fixme`, `fail`, and `slow`, on
both `test` and `describe`. Hooks are `beforeAll`, `afterAll`, `beforeEach`, and
`afterEach`; fixtures are registered with `test.extend`.

## Exit codes

`tsheet test` exits `0` only when every result is `passed`, `skipped`, `fixme`,
`expectedFailure`, or `flaky`. Failed, timed-out, interrupted, collection-error,
and zero-collected runs exit non-zero.

## Architecture

- **Rust core** — discovery, scheduling, retries, result classification, and
  reporters live in `crates/turbosheet-core` and `crates/turbosheet-cli`.
- **Node worker** — `packages/test` loads test files as ES modules, registers
  live test and hook functions, and executes one plan at a time.
- **Framed control channel** — the CLI and worker exchange CBOR frames over a
  loopback socket; user logs are captured separately and attributed to tests.
- **Chromium adapter** — `packages/test/src/browser.ts` drives the native
  `launch` / `newContext` / `newPage` / `close` lifecycle.

No performance comparison against another framework is claimed. See
[CLAIMS.md](./CLAIMS.md).

## Current limits

- The package is not published to npm; build from source.
- Chromium is the only browser backend with a source implementation.
- Test-runner compatibility is proven against the checked-in corpus, not
  against arbitrary Playwright or Cypress suites.
- The CLI exposes `test`, `install`, `devices`, `migrate`, `init`, `debug`,
  `codegen`, `show-trace`, `export-trace`, and `help`; `test` is documented
  above, `migrate` in [docs/migration-guide.md](./docs/migration-guide.md).

## Project documents

- [STATUS.md](./STATUS.md) — generated corpus coverage
- [CLAIMS.md](./CLAIMS.md) — claim-to-evidence ledger
- [AUDIT.md](./AUDIT.md) — pre-Phase 0 audit and acceptance gate
- [DECISIONS.md](./DECISIONS.md) — resolved design decisions
- [AGENTS.md](./AGENTS.md) — repository toolchain conventions

## License

MIT — see [LICENSE](./LICENSE).
