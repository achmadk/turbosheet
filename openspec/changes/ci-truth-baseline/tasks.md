# Tasks

## 1. Browser evidence

- [ ] 1.1 Add a Chromium job to `.github/workflows/ci.yml` running the ignored browser fixtures
- [ ] 1.2 Record a dry run where a broken browser fixture fails the job
- [ ] 1.3 Declare `engines.node` for the tested LTS lines

## 2. Lint policy

- [ ] 2.1 Fix the 24 `vp check` warnings or record them in `CLAIMS.md`
- [ ] 2.2 Enable `unwrap_used` and `expect_used` in `turbosheet-core` and `turbosheet-cli`
- [ ] 2.3 Document the `turbosheet-napi` exemption until engine extraction

## 3. Audit

- [ ] 3.1 Append the `29e5d2f` residual findings to `AUDIT.md` with reproduction commands
- [ ] 3.2 Run `vp check`, `cargo clippy --workspace --all-targets --all-features`, and `check-claims`
