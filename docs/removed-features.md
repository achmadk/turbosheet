# Removed features

This file records code removed from the testing product so the change is
reviewable instead of silently disabled. Removed code remains reachable at
commit `c8ca71e`, the last commit before this change.

## Swarm mode

- **Removed:** `src/swarm/` (controller, orchestrator, autoscaler, pool, job,
  health, metrics, tenant, state, worker, API) and the `swarm` Cargo feature.
- **Dependency removed:** `redis`, which only the swarm state store used.
- **Why:** Swarm is a distributed multi-tenant service, not part of the
  Phase 0 testing spine. It was optional, untested, and would reintroduce a
  Redis requirement into the test runner crate.
- **Where:** `src/swarm/` at `c8ca71e`; the workspace split moved it to
  `crates/turbosheet-napi/src/swarm/` before deletion. Recover with
  `git log --follow -- src/swarm`.

## Edge / WASM mode

- **Removed:** `src/edge/` (orchestrator, protocol, routing, runner, runtime)
  and the `edge` module gate in `src/lib.rs`.
- **Dependencies removed:** the crate's direct `wasm32` target dependencies
  `wasm-bindgen`, `js-sys`, and `web-sys`. Transitive lock entries belonging to
  other crates' wasm targets may still appear.
- **Why:** The edge module was gated on an undeclared `edge` feature and mixed
  target-specific code into the Node testing crate. Phase 0 has no edge
  product surface.
- **Where:** `src/edge/` at `c8ca71e`; the workspace split moved it to
  `crates/turbosheet-napi/src/edge/` before deletion.

## Stealth / anti-bot name randomisation

- **Removed:** `src/injection/stealth.rs` (`StealthConfig`,
  `StealthNameStyle`) and every engine call that generated random global or
  binding names. Injected scripts now use the fixed names `__TS_GLOBAL__` and
  `__TS_BINDING__`.
- **Why:** Stealth exists to evade anti-bot detection, which is outside the
  testing product's scope. Keeping it also made the injection path depend on a
  hidden configuration that tests did not cover.
- **Where:** `src/injection/stealth.rs` at `c8ca71e`; the workspace split
  moved it to `crates/turbosheet-napi/src/injection/stealth.rs` before
  deletion.

## Unused network and helper code

The zero-warning build in group 2 removed code that was compiled but never
reachable:

- `src/network/cert.rs`: a MitM certificate generator built on `rcgen` that no
  proxy path constructed. The `rcgen` dependency was removed with it.
- The `WebSocketHandler` trait, `WsRouteHandler`, and the unused
  `websocket_routes` / `port` fields of `NetworkProxy`. HTTP routing remains.
- `BrowserBinaryManager::list_installed`, an unused helper that also kept a
  second copy of platform detection.
- The unused `JsNetworkRequestEvent`, `JsNetworkResponseEvent`, and context
  unregister helpers in `src/network/events.rs`. The dispatch path used by
  `page.on(...)` and `context.on(...)` remains.
- Unused fields and imports that only existed to support the code above.

## Silent stubs replaced with typed errors

The Phase 0 audit removed the remaining silent placeholders in compiled
modules:

- `PageEngine` storage accessors, `emulate_media`, `set_offline`, and
  `throttle` in `crates/turbosheet-napi/src/engine/mod.rs` used to return an
  empty map or `Ok(())`. They now return a typed unsupported error. The
  Chromium engine overrides every one of them, so the production path is
  unchanged.
- The mock engines in the same file's test module used 47
  `unimplemented!()` arms. They return a typed error instead; no test relied
  on a panic.
- Feature-gated `trace_*` and `visual_*` functions in
  `crates/turbosheet-napi/src/lib.rs` used to `panic!` when a feature was off.
  They now return `napi::Error` with the required feature named.
- JavaScript dialogs are no longer auto-accepted after a fixed five-second
  sleep. The policy comes from the `acceptDialogs` launch option, defaults to
  dismiss, and is applied when the CDP event arrives
  (`crates/turbosheet-napi/src/dialog.rs`).
- Actionability waits no longer poll on a page-lifetime interval. The injected
  script watches DOM, scroll, resize, transition, animation, fonts, and a
  bounded animation-frame chain before timing out.

Kept as successful no-ops on purpose: `set_page_id` (used by non-Chromium
event dispatch), fetch interception enable/disable (documented Chromium-only,
typed error when enabled elsewhere), and `disable_websocket_interception`
(idempotent teardown; enabling it returns a typed error).
