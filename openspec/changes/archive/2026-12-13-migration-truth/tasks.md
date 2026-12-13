# Tasks

## 1. Transformer runs on the shipped toolchain

- [x] 1.1 Add `typescript-legacy` (`npm:typescript@5`) as a dev dependency and import it in `cli/ast-transformer.js` instead of the workspace `typescript`
- [x] 1.2 Prove `tsheet migrate playwright --dir test-migration/playwright --dry-run` no longer throws on `ScriptTarget`

## 2. Advertised frameworks are implemented

- [x] 2.1 Support `puppeteer` in `cli/migrate.js` (discovery pattern plus the shared page-API mapping)
- [x] 2.2 Keep help text and rejection message listing exactly `playwright`, `cypress`, `puppeteer`; unknown framework exits non-zero naming all three

## 3. Corpus with checked-in expected output

- [x] 3.1 Restructure `test-migration/` into `playwright/`, `cypress/`, `puppeteer/` with hooks, locators, text and attribute assertions, and one deliberately unexpressible API per framework
- [x] 3.2 Check in `test-migration/expected/*.tsheet.ts` and confirm each runs under `tsheet test`
- [x] 3.3 Add a test that migrates each corpus entry, compares the output with the expected file, and runs `tsheet test` on the result

## 4. Docs and claims

- [x] 4.1 Remove the unmeasured "high-performance native engine" claim from `docs/migration-guide.md`
- [x] 4.2 Correct the README command list to the commands the CLI dispatches
- [x] 4.3 Cover migration documents in `scripts/check-claims.mjs` and prove it fails when an unbacked performance adjective is added
- [x] 4.4 Add a `CLAIMS.md` row for `tsheet migrate` with evidence

## 5. Verification

- [x] 5.1 Run `vp check`, `cargo test --workspace`, `openspec validate --all`, `node scripts/check-claims.mjs`, `node scripts/generate-status.mjs --check`
- [x] 5.2 Set ROADMAP row 5b to `active` and record the outcome
