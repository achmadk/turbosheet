# Design

## Rename, not extract

The crate boundary is already correct: `turbosheet-protocol` owns the frame enum, CBOR codec, plan and result types, and depends on nothing in the workspace. Only its name collides with the browser-protocol crate `MISSION.md` reserves. So this change moves a directory, renames a package, and rewrites import paths. No type, frame, field or function changes.

## Dependency direction stays the same

```
turbosheet-ipc        outcome, result, plan, frame codec
      ▲
      ├── turbosheet-runner   discovery, planning, scheduling, supervision
      └── turbosheet-core     reporters + re-export aliases
                ▲
        turbosheet-cli / turbosheet-napi
```

`turbosheet-core` keeps its `pub mod result { pub use turbosheet_ipc::result::* }` aliases (and the `outcome`, `plan`, `protocol` equivalents), so the CLI, N-API and every test keep compiling without a path change. Those aliases are deleted when reporters move to the artifacts crate, as D12 records.

## Naming

- Package and directory: `turbosheet-ipc` / `crates/turbosheet-ipc`.
- Rust crate path: `turbosheet_ipc`.
- `turbosheet-protocol` is left unclaimed for typed CDP, WebDriver BiDi and WebDriver classic clients. D13 records this.

## Documentation touch points

The synced `openspec/specs/runner-protocol/spec.md` names the old crate in its build-without-Node command. It is updated in the same change so the spec does not describe a crate that no longer exists. Historical archived changes keep the old name; they describe the tree at their own commit.

## Rollback

`git mv` back and revert the manifest/path edits. No data, protocol or public API is affected, so rollback carries no migration cost.
