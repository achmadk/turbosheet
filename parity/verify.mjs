import { join } from "node:path";
import { git, isMain, readJson, root, suiteByName } from "./lib.mjs";

/**
 * Fail when anything outside the seam differs from the pinned commit. The
 * working tree is checked too, so a run that writes a HAR file cannot pass.
 */
export function verifySuite(suite, dir, { allowPackageJson = false } = {}) {
  const paths = [suite.testDir, suite.configFile];
  const changed = git(["diff", "--name-only", suite.commit, "--", ...paths], dir)
    .split("\n")
    .filter(Boolean);
  const packageChanged = allowPackageJson
    ? []
    : git(["diff", "--name-only", suite.commit, "--", "package.json"], dir)
        .split("\n")
        .filter(Boolean);
  const untracked = git(["ls-files", "--others", "--exclude-standard", "--", ...paths], dir)
    .split("\n")
    .filter(Boolean);

  const first = [...changed, ...packageChanged, ...untracked][0];
  if (first) {
    const detail = git(["status", "--porcelain", "--", first], dir);
    throw new Error(`pinned file differs from ${suite.commit}: ${first}\n${detail}`);
  }
}

if (isMain(import.meta.url)) {
  const suites = readJson(join(root, "parity", "suites.json"));
  const name = process.argv[2] ?? suites.suites[0].name;
  const suite = suiteByName(suites, name);
  const dir = join(root, "parity", ".work", suite.name);
  verifySuite(suite, dir);
  console.log(`${name} matches ${suite.commit}`);
}
