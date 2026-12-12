# Make CI back the Phase 0 claims

## Why

Phase 0 is archived as complete, but three of its claims are not enforced by CI:

- The exit criteria names a Chromium E2E job. There is none; the browser fixtures
  are `#[ignore]` so no engine behaviour is tested on a pull request.
- The exit criteria says zero warnings. `vp check` reports 24 warnings, and
  `clippy::unwrap_used`/`expect_used` were named but never enabled.
- `package.json` declares no supported Node versions, so the worker runtime
  policy is implicit.

A claim that CI cannot fail is not evidence.

## What Changes

- Add a Chromium job that runs the ignored browser fixtures through the real CLI
  and fails when an expected outcome changes.
- Add `engines` to `package.json` listing the Node LTS lines the corpus runs on.
- Decide the warning policy: fix the 24 lint warnings or record them in
  `CLAIMS.md` with a date and a reason.
- Enable `unwrap_used` and `expect_used` for `turbosheet-core` and
  `turbosheet-cli`; document the engine crate exemption until it is extracted.
- Append a residual-findings section to `AUDIT.md` for commit `29e5d2f`: the 23
  sleeps, 97 `unwrap()` sites, and the `--no-sandbox` in `component/mount.rs`.

## Capabilities

- New: none.
- Modified: `build-integrity` (CI must enforce what the exit criteria claims).

## Acceptance

1. `.github/workflows/ci.yml` has a browser job that installs Chromium, runs the
   ignored browser tests, and fails on a mismatch.
2. A deliberately broken browser fixture turns that job red in a dry run
   recorded in the pull request.
3. `package.json` has `engines.node` covering every LTS line CI actually runs.
4. `vp check` reports zero warnings, or `CLAIMS.md` records the warning policy.
5. `cargo clippy -p turbosheet-core -p turbosheet-cli -- -D warnings` fails on a
   new `unwrap()` outside tests.
6. `AUDIT.md` lists the residual findings with file paths and reproduction
   commands.

## Impact

- CI pipeline and manifest only; no runtime behaviour change.
- The engine exemption is explicit, so extraction can remove it deliberately.
