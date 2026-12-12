# Design

## Rule

A change leaves the active list only one of three ways: archived with every
task checked and its spec delta true of the code, frozen with a named
prerequisite, or narrowed by deleting a requirement that was never shipped and
recording the cut.

## Per change

- `landing-page-realignment`: 34/34 already. Archive after re-running the claim
  checker, because that checker is the acceptance evidence for the page.
- `fix-vp-check-typescript-errors`: task 6.2 (`vp test`) is the only open item.
  The suite is now runnable (`vp test run`), so run it and close the task. If it
  regresses, freeze instead.
- `add-full-locator-support`: `frameLocator` is required by the delta spec but
  was deliberately deferred. Delete that one requirement, record the deferral in
  the proposal and as a new `ROADMAP.md` row, then archive. Keeping the
  requirement while shipping without it would be a false claim.

## Order

Archive only after `openspec validate --all` and `openspec list` show the
intended state, so a failed step never leaves a change half-moved.
