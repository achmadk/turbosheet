# Close or freeze the pre-slice changes

## Why

`openspec list` still shows three changes from before Phase 0 was redefined.
Their checkbox counts are not proof: `landing-page-realignment` is 34/34,
`fix-vp-check-typescript-errors` is 20/21, and `add-full-locator-support` is
24/25. Two of them claim completion while one task each stays open, and the
work they describe predates the current crate layout.

## What Changes

- Archive `landing-page-realignment` after confirming its acceptance evidence
  still holds against the current landing page.
- Finish the single open task in `fix-vp-check-typescript-errors`, or freeze it.
- Finish the single open task in `add-full-locator-support`, or freeze it.
- Record every outcome in `ROADMAP.md` so "active" means work in flight.

## Acceptance

1. `openspec list` contains only changes that can proceed now.
2. Every archived change passes `openspec validate --all` and has zero unchecked
   tasks.
3. Every frozen change is listed in `openspec/frozen/README.md` with a
   prerequisite.
4. `docs/roadmap.md` and `ROADMAP.md` agree on what is active.

## Impact

- OpenSpec state only; no runtime code change unless a finish task requires it.
