# Tasks

## 1. Declare the lines

- [x] 1.1 Set `engines.node` to `^22 || ^24 || ^26` in `package.json`
- [x] 1.2 Record D14 in `DECISIONS.md`: lines, check date, release-schedule source, drop rule

## 2. Prove the lines in CI

- [x] 2.1 Add a `node-matrix` job to `.github/workflows/ci.yml` over exactly 22, 24, 26 running `pnpm exec vp test run`
- [x] 2.2 Add the real-CLI fixture step to each matrix entry and assert the `passed` outcome

## 3. Evidence

- [x] 3.1 Add the Node support claim to `CLAIMS.md` pointing at the matrix job
- [x] 3.2 Mark ROADMAP row 4b active, then verify `openspec validate --all`, `check-claims`, `generate-status --check`, `vp check`
