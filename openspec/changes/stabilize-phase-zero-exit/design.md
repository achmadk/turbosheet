# Design

## Freeze convention

`openspec/frozen/` is outside the active-change scan. Each frozen change keeps
its `.openspec.yaml`, proposal, design, specs, and tasks. The directory README
records why it is frozen and the prerequisite for reopening it.

## Documentation

`AUDIT.md` keeps the `c8ca71e` findings as history. Its gate section now points
to the archived Phase 0 change and the closure commit. `DECISIONS.md` keeps
D1-D10 as historical rationale and adds D11 for closure and freeze.
