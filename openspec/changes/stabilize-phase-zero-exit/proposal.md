# Stabilize the Phase 0 exit

## Why

Phase 0 is closed and CI is green, but the repository still points at the old
active change, and two partial browser features remain in the active set. That
makes the next architectural work ambiguous.

## What Changes

- Mark `AUDIT.md` as a historical snapshot and point its exit evidence at the
  archived Phase 0 change.
- Re-ground `DECISIONS.md` on the closure commit and add the freeze decision.
- Move Firefox/WebKit completeness and video recording to `openspec/frozen/`.
- Add `MISSION.md` and align `docs/roadmap.md` with the next boundaries.

## Impact

- No runtime code changes.
- Active OpenSpec changes are only the work that can proceed now.
- Frozen features remain readable and are not completion evidence.
