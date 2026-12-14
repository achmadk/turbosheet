import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { checkoutDir, ensureDir, git, isMain, readJson, root, run, suiteByName } from "./lib.mjs";

export function fetchSuite(suite, { fresh = false } = {}) {
  const dir = checkoutDir(suite);
  if (fresh && existsSync(dir)) rmSync(dir, { recursive: true, force: true });

  if (!existsSync(join(dir, ".git"))) {
    ensureDir(dir);
    run("git", ["init", "--quiet"], { cwd: dir });
    git(["remote", "add", "origin", suite.repo], dir);
  }

  // GitHub supports fetching an arbitrary SHA with depth 1; anything else fails
  // loudly instead of falling back to a branch.
  run("git", ["fetch", "--quiet", "--depth", "1", "origin", suite.commit], { cwd: dir });
  run("git", ["checkout", "--quiet", "--detach", "FETCH_HEAD"], { cwd: dir });

  const head = git(["rev-parse", "HEAD"], dir);
  if (head !== suite.commit) {
    throw new Error(`fetched HEAD ${head} does not match pinned ${suite.commit}`);
  }
  return dir;
}

if (isMain(import.meta.url)) {
  const suites = readJson(join(root, "parity", "suites.json"));
  const name = process.argv[2] ?? suites.suites[0].name;
  const dir = fetchSuite(suiteByName(suites, name), { fresh: process.argv.includes("--fresh") });
  console.log(`fetched ${name} at ${git(["rev-parse", "HEAD"], dir)} into ${dir}`);
}
