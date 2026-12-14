# Roadmap

[`MISSION.md`](./MISSION.md) is the charter: the two rules, the TypeScript/Rust
split, and the non-goals. This file is the plan: phases, permanent gates, and the
change that proves each item. [`STATUS.md`](./STATUS.md) and
[`CLAIMS.md`](./CLAIMS.md) are generated from results, and only they may be
quoted as progress.

## Permanent gates

A gate is a CI job, not a checklist. A phase does not start until the gates that
protect its claims exist.

| Gate | Enforces                                                                 | Status  | Evidence                                     |
| ---- | ------------------------------------------------------------------------ | ------- | -------------------------------------------- |
| G1   | Every outcome runs through the real CLI and every reporter (false green) | active  | `crates/turbosheet-cli/tests/meta_corpus.rs` |
| G2   | Every public claim links to evidence                                     | active  | `scripts/check-claims.mjs`, `CLAIMS.md`      |
| G3   | Engine × capability results are generated, never written by hand         | missing | —                                            |
| G4   | The outcome classifier and scheduler stay above a mutation-score floor   | missing | —                                            |
| G5   | Performance claims come from a pinned, repeatable run                    | missing | —                                            |
| G6   | No stub, no-op, or reachable `unimplemented!()` in a shipped path        | missing | —                                            |

## Phases

| Phase | Exit criterion                                                                | Status                    |
| ----- | ----------------------------------------------------------------------------- | ------------------------- |
| P0    | Make it honest: six-target CI green with the false-green corpus               | done, archived 2026-12-11 |
| P1    | A runner you can trust: Playwright suites match outcomes after an import swap | in progress (slice 1)     |
| P2    | Chromium excellence: input, waiting, and network conformance; flake torture   | not started               |
| P3    | Firefox and Safari: 95% Firefox conformance; WebKit subset documented         | frozen                    |
| P4    | Debugging, visual, and scale: trace viewer, UI mode, visual review, serve     | not started               |
| P5    | Differentiators: devices, MCP, accessibility, cross-engine mocking            | not started               |
| P6    | Migration and 1.0: codemods, six-target publish with provenance, benchmark    | not started               |

Frozen work lives in `openspec/frozen/`. It is preserved, not progress.

## Change index

Every item is one OpenSpec change with its acceptance tests in the proposal.
`next` means not started.

| Order | Change                         | Phase | Depends on | Status   |
| ----- | ------------------------------ | ----- | ---------- | -------- |
| 1     | `playwright-test-api-slice`    | P1    | —          | archived |
| 2     | `ci-truth-baseline`            | gates | 1          | archived |
| 3     | `close-stale-changes`          | gates | —          | archived |
| 4     | `extract-runner-protocol`      | P1    | 2, 3       | archived |
| 4a    | `rename-worker-protocol-crate` | gates | 4          | archived |
| 4b    | `node-support-matrix`          | gates | 4          | active   |
| 5     | `config-and-projects`          | P1    | 4          | active   |
| 5a    | `playwright-parity-suites`     | P1    | 5, 8       | proposed |
| 5b    | `migration-truth`              | P1    | 4          | active   |
| 6     | `extract-engine-boundary`      | P2    | 4          | next     |
| 7     | `conformance-harness`          | P2    | 6          | next     |
| 8     | `sharding-and-merge`           | P1    | 4, 5       | next     |
| 9     | `mutation-and-fuzz-baseline`   | gates | 4          | archived |
| 10    | `benchmark-harness`            | gates | 4, 5a, 5b  | proposed |
| 11    | `component-frame-locator`      | P2    | 6          | deferred |

## Rules

- A change archives only after CI proves its acceptance tests.
- A gate is added in the same change that first makes a claim it protects.
- No percentage, speed, memory, or maturity claim appears outside the ledger.
- A phase with a frozen dependency does not start; unfreeze it as its own change
  once the prerequisite is merged.
