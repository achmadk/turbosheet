// Fails when the mutation score of a cargo-mutants run drops below a floor.
// Score = detected / testable, where detected = caught or killed by a build
// failure, and unviable mutants are excluded because no test can catch them.
import { readFileSync } from "node:fs";

const [path = "mutants.out/outcomes.json", ...rest] = process.argv.slice(2);
const floorIndex = rest.indexOf("--floor");
const floor = floorIndex === -1 ? 0 : Number(rest[floorIndex + 1]);

const raw = JSON.parse(readFileSync(path, "utf8"));
const entries = Array.isArray(raw) ? raw : raw.outcomes;

if (!Array.isArray(entries)) {
  console.error(`no outcomes array in ${path}`);
  process.exit(2);
}

const detected = new Set(["CaughtMutant", "Failure"]);
let hit = 0;
let total = 0;
const missed = [];

for (const entry of entries) {
  const scenario = entry.scenario;
  const isBaseline =
    scenario === "Baseline" || (scenario && typeof scenario === "object" && "Baseline" in scenario);
  if (isBaseline || entry.summary === "Unviable") continue;

  total += 1;
  if (detected.has(entry.summary)) hit += 1;
  else {
    const name =
      (typeof scenario === "object" && scenario?.Mutant?.name) ||
      (typeof scenario === "string" ? scenario : JSON.stringify(scenario));
    missed.push(`${entry.summary} ${name}`);
  }
}

const score = total === 0 ? 100 : (hit / total) * 100;
console.log(`mutation score: ${score.toFixed(1)}% (${hit}/${total} detected, floor ${floor}%)`);
for (const name of missed) console.log(`  survived: ${name}`);

if (score < floor) {
  console.error(`mutation score ${score.toFixed(1)}% is below the floor ${floor}%`);
  process.exit(1);
}
