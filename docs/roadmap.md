# Roadmap

Phase 0 is closed and archived at [`openspec/changes/archive/2026-12-11-phase-0-honest-spine`](../openspec/changes/archive/2026-12-11-phase-0-honest-spine/). The long-term direction is in [`MISSION.md`](../MISSION.md). The next work is runner and engine boundary extraction; Firefox/WebKit and video are frozen until those boundaries exist.

## Current phases

1. **Phase 0 — Honest spine.** Real module execution, typed fail-closed outcomes, framed worker IPC, `tsheet test`, 60-fixture meta-corpus, offline build, three-crate workspace, CI, safety fixes, and a claims ledger.
2. **Phase 1 — Fixtures, projects, sharding, reporters.** Expand the Playwright-compatible surface on top of the spine.
3. **Phase 2 — Engine extraction and browser completeness.** Extract `turbosheet-engine`, then take on Firefox/WebKit conformance, actionability, and network work.
4. **Later phases — Visual, video, traces, mobile, AI/MCP, cloud.** Each starts as a focused change with its own acceptance tests and evidence.

## Historical roadmap material

The former `turbosheet-complete-dominance` change is preserved at [`openspec/withdrawn/turbosheet-complete-dominance`](../openspec/withdrawn/turbosheet-complete-dominance/). It is a source of ideas, not a plan and not evidence of completion. Its 290-task inventory must not be used as a progress metric.

The rule for reinstating an item from that roadmap:

1. Write a focused OpenSpec change.
2. Define the observable acceptance test first.
3. Do not mark it complete until that test runs and passes in CI.
