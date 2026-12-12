# Design

## Declared lines

Node's release schedule on 2026-12-12 (nodejs.org/previous-releases):

| Line | Status                   | End of life |
| ---- | ------------------------ | ----------- |
| 18   | ended 2025-04-30         | drop        |
| 20   | ended 2026-04-30         | drop        |
| 22   | maintenance LTS          | 2027-04-30  |
| 24   | active LTS               | 2028-04-30  |
| 26   | active LTS since 2026-10 | 2029-04-30  |

So `engines.node` becomes `^22 || ^24 || ^26`, and the matrix lists exactly those
three lines. Dropping a line later is a `DECISIONS.md` entry, not a silent edit.

## Why the worker already runs on 22+

`turbosheet-runner` spawns plain `node <entry>` with no flags
(`crates/turbosheet-runner/src/worker.rs`). The entry is
`packages/test/src/main.ts`, which relies on Node's built-in type stripping
(default since 23.6 and backported to 22.18). A line that cannot strip types
cannot run the worker, so the matrix is the honest test of the claim.

## CI job

A separate `node-matrix` job rather than an entry in the existing `check` job, so
a runtime failure is attributable to one line. Each entry:

1. installs pnpm, the matrix Node line, and the pinned Rust toolchain;
2. `pnpm install --frozen-lockfile` and `pnpm run build:js`;
3. `pnpm exec vp test run` — the TypeScript suite on that runtime;
4. one meta-corpus fixture through the real CLI
   (`cargo run -p turbosheet-cli -- test meta/fixtures/outcomes/passed.tsheet.ts --reporter json`)
   and asserts the JSON reports `passed`.

The four steps are the worker proof: module loading, the registry, the CLI, and
the framed IPC all execute on the declared line.

## Boundaries

No runtime change. The six-target build and Chromium jobs keep using
`.node-version` (26), which stays the development line.
