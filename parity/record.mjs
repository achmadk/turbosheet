import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readJson, root, run, suiteByName, writeJson } from "./lib.mjs";
import { fetchSuite } from "./fetch.mjs";
import { verifySuite } from "./verify.mjs";
import { applySeam, installBase } from "./prepare.mjs";
import { runPlaywright, runTurbosheet } from "./run.mjs";
import { compare, normalizePlaywright, normalizeTurbosheet } from "./compare.mjs";

const suites = readJson(join(root, "parity/suites.json"));
const name = process.argv[2] ?? suites.suites[0].name;
const suite = suiteByName(suites, name);
const flakes = readJson(join(root, "parity/flakes.json"));
const dir = fetchSuite(suite);

verifySuite(suite, dir);
installBase(suite, dir);
const playwrightVersion = run("npx", ["--no-install", "playwright", "--version"], {
  cwd: dir,
}).stdout.trim();
const playwright = runPlaywright(suite, dir);

applySeam(suite, dir);
verifySuite(suite, dir, { allowPackageJson: true });
const turbosheet = runTurbosheet(suite, dir);
verifySuite(suite, dir, { allowPackageJson: true });

const { checked, diffs } = compare(
  normalizePlaywright(playwright.report, dir),
  normalizeTurbosheet(turbosheet.report, dir),
  flakes,
);

const date = new Date().toISOString().slice(0, 10);
const evidence = join(root, "evidence/parity", suite.name, date);
mkdirSync(evidence, { recursive: true });
writeJson(join(evidence, "suite.json"), {
  name: suite.name,
  repo: suite.repo,
  commit: suite.commit,
  project: suite.project,
  playwrightVersion,
});
writeJson(join(evidence, "versions.json"), {
  node: process.version,
  os: `${process.platform} ${process.arch} ${process.release.name}`,
  turbosheet: readJson(join(root, "package.json")).version,
  playwright: suite.playwrightVersion,
});
writeJson(join(evidence, "playwright.json"), playwright.report);
writeJson(join(evidence, "turbosheet.json"), turbosheet.report);
writeJson(join(evidence, "diff.json"), diffs);
writeFileSync(
  join(evidence, "command.txt"),
  [
    `node parity/record.mjs ${name}`,
    `playwright exit ${playwright.status}, turbosheet exit ${turbosheet.status}`,
    `checked ${checked} tests, ${diffs.length} differences`,
    "",
  ].join("\n"),
);

if (diffs.length > 0) {
  console.error(`${diffs.length}/${checked} tests differ; see ${evidence}/diff.json`);
  process.exitCode = 1;
} else {
  console.log(`${checked} tests match across projects`);
}
