# Declare and test the supported Node lines

## Why

`ci-truth-baseline` added `"engines": { "node": ">=26" }` because 26 is the line CI happened to test. The charter says the worker runs on **every Node LTS line still in support** (dropping 18 and 20). In December 2026 that means 22, 24 and 26, verified against Node's release schedule at implementation time.

So the repository currently declares a narrower range than it intends, and no CI job runs the worker on 22 or 24. Either the range is wrong or the claim is — both are honesty defects of the kind P0 removed.

## What Changes

- Replace the single-line `engines.node` with every LTS line still in support (start: `^22 || ^24 || ^26`).
- Add a Node matrix job to `.github/workflows/ci.yml` that runs the worker on each declared line: `pnpm exec vp test run`, plus one meta-corpus fixture through the real CLI to prove module loading on that runtime.
- Keep the existing six-target build and Chromium jobs unchanged.
- Record **D14** in `DECISIONS.md`: which lines are supported, the verification date and the source used, and that dropping a line is a decision, not a default.
- Update the `CLAIMS.md` Node claim's evidence and date.

## Acceptance

1. `package.json` `engines.node` enumerates every declared LTS line and no others.
2. CI has a job matrix over exactly those lines; each entry runs `vp test run` and at least one `tsheet test` fixture through the real CLI.
3. Node 18 and 20 are rejected by `engines` and are absent from the matrix.
4. A deliberately broken matrix entry (a line not in `engines`) is visible in review as a mismatch — the two lists are compared by the change's own notes/evidence, not by memory.
5. `DECISIONS.md` D14 names the lines, the check date and the release-schedule source; `CLAIMS.md` evidence points at the matrix job.
6. Existing checks stay green: `vp check`, workspace clippy, `openspec validate --all`, `check-claims`, `generate-status --check`.

## Impact

- CI configuration, `package.json`, `DECISIONS.md`, `CLAIMS.md` and `ROADMAP.md`.
- No runtime behaviour change. CI minutes increase by one short job per declared line.
