# Design

## The model

A run is a fixed cost plus a cost per step:

```
wall = fixed + steps x per-step

Playwright   B  + steps x p        B = node + browser + context
TurboSheet   b  + steps x t        b = node + worker, t = one CBOR frame
Cypress      C  + steps x q        C = Electron + bundled Chromium
Puppeteer    P  + steps x r        P = node + Chromium over CDP
```

TurboSheet wins only where `b + steps x t < B + steps x p`, i.e. above

```
N* = (B - b) / (p - t)
```

The harness measures the four constants and prints `N*`. A single "x times
faster" number is not an output of this harness; it is a rounding error with a
marketing budget.

## Tiers

| Tier          | Shape                         | What it isolates                       |
| ------------- | ----------------------------- | -------------------------------------- |
| `startup`     | one test, one assertion       | `B`, `b`, `C`, `P`                     |
| `per-step`    | one test, 200 steps           | `p`, `t`, `q`, `r`                     |
| `suite-small` | 4 files x 5 tests x 10 steps  | below the crossover, where we may lose |
| `suite-large` | 4 files x 5 tests x 100 steps | above the crossover                    |

`startup` and `per-step` feed the regression, `suite-small` and `suite-large`
feed the claim. Reporting only `suite-large` would be cherry-picking.

## Corpus

`bench/scenario/playwright/` is the source of truth: ordinary `@playwright/test`
specs using only APIs with a TurboSheet equivalent (locator, click, fill,
`toHaveText`, `toHaveAttribute`, `toHaveCount`). Cypress and Puppeteer versions
express the same steps in their own idiom. The TurboSheet column is produced by
`tsheet migrate`, not written by hand, so the fourth column cannot be tuned.

Any Playwright API the codemod cannot express is a migration blocker: it is
removed from the corpus and listed in the report. The corpus is reviewed once,
frozen, and identified by commit.

## Fairness rules

- One Chromium build for all CDP tools: Playwright is pointed at Puppeteer's
  binary via `executablePath`, and the revision is recorded.
- Cypress bundles its own browser and cannot be pointed elsewhere. That is
  recorded as a deviation and its column is never used to compute `N*`.
- Tracing, video, screenshots, and HTML reporters off everywhere; default
  reporter only, output discarded.
- Cold (first run, no caches) and warm (repeat) are separate rows. A claim that
  rests on warm caches says so; a claim that includes install time is not ours.
- Headless, one worker per tool where the tool has a worker concept.
- Fixed machine, recorded in every row. A second machine is a second table.

## Statistics

Decided before the first run: N >= 5 repetitions per tool per tier, publish
median and interquartile range, never the mean. A difference is claimed only when
it exceeds the spread; otherwise the row reads "no measurable difference". The
harness prints the spread, so the decision cannot be made after seeing it.

## Enforcement

Wall-clock time cannot gate CI — competitor timing is not our code, and
`ubuntu-latest` is noisy. G5 is therefore enforced structurally, like G2: a
number in a document needs a `CLAIMS.md` row pointing at a recorded run, and
`scripts/check-claims.mjs` fails otherwise. `bench/run.mjs` is a local,
on-demand job invoked by the release checklist, not by every pull request.

## Risks

- **Parity gap.** Without `playwright-parity-suites`, TurboSheet may fail
  scenarios the others pass; a fast failure is not a win. The harness records
  pass/fail per tool per tier and refuses to compute a ratio when outcomes
  differ.
- **Pre-P2 browser semantics.** Our Chromium adapter has no input/waiting/
  network conformance yet, so a browser tier may legitimately lose. The loss is
  published.
- **Crossover above typical suites.** If `N*` lands beyond ordinary suite sizes,
  the honest claim is uninteresting. Better learned before publication.
- **Cypress bundling.** Its column is structurally slower and apples-to-oranges;
  the table says so in the header, not in a footnote.
- **Tool drift.** Versions are pinned; bumping one is a new measurement, never a
  silent refresh.
