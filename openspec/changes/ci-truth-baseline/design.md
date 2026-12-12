# Design

## Browser job

Reuse the existing ignored tests instead of a second harness:

- `cargo test -p turbosheet-cli --test meta_corpus -- --ignored` for the page
  fixture and the web-first expect fixture.
- Install Chromium on the runner before the job and skip the job only when the
  browser cannot be installed.

The job is separate from the corpus job so a browser failure is attributable.

## Lint policy

`unwrap_used`/`expect_used` go in each crate's `[lints.clippy]` with
`priority = -1`, tests exempt through `#[allow]` at test modules. The napi crate
keeps the lint off with a comment naming `extract-engine-boundary` as the change
that enables it.

## Residual audit

`AUDIT.md` gains a dated section rather than a rewrite: the historical `c8ca71e`
findings stay intact, and the new section records what is still true at
`29e5d2f` with counts and paths.
