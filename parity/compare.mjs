import { isMain } from "./lib.mjs";

function normalizePath(file, rootDir) {
  let path = (file ?? "").replace(/\\/g, "/").replace(/^\.\//, "");
  if (rootDir) {
    const prefix = `${rootDir.replace(/\\/g, "/").replace(/\/$/, "")}/`;
    if (path.startsWith(prefix)) path = path.slice(prefix.length);
  }
  return path;
}

function key(project, file, suitePath, title) {
  return [project || "default", normalizePath(file), suitePath.join(" > "), title].join("|");
}

function playwrightOutcome(test) {
  const status = test.status ?? test.results?.at(-1)?.status;
  if (status === "expected") return "passed";
  if (status === "flaky") return "flaky";
  if (status === "skipped") return "skipped";
  if (test.results?.at(-1)?.status === "timedOut") return "timedOut";
  return "failed";
}

export function normalizePlaywright(report, rootDir) {
  const rows = [];
  const walk = (suite, inheritedFile, path) => {
    const file = suite.file ?? inheritedFile;
    const nextPath = suite.file ? path : [...path, suite.title].filter(Boolean);
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) {
        rows.push({
          key: key(test.projectName, normalizePath(file, rootDir), nextPath, spec.title),
          outcome: playwrightOutcome(test),
          retries: Math.max(0, (test.results?.length ?? 1) - 1),
        });
      }
    }
    for (const child of suite.suites ?? []) walk(child, file, nextPath);
  };
  for (const suite of report.suites ?? []) walk(suite, undefined, []);
  return rows;
}

export function normalizeTurbosheet(report, rootDir) {
  return (report.results ?? []).map((result) => ({
    key: key(
      result.project,
      normalizePath(result.file, rootDir),
      result.suitePath ?? [],
      result.testName,
    ),
    outcome: result.outcome,
    retries: result.retries ?? 0,
  }));
}

/**
 * Compare the two runs. A diff survives only when `flakes` lists the same key
 * and both outcomes with a link to the recorded Playwright attempt.
 */
export function compare(playwright, turbosheet, flakes = []) {
  const left = new Map(playwright.map((row) => [row.key, row]));
  const right = new Map(turbosheet.map((row) => [row.key, row]));
  const keys = Array.from(new Set([...left.keys(), ...right.keys()])).sort((a, b) =>
    String(a).localeCompare(String(b)),
  );
  const diffs = [];

  for (const current of keys) {
    const a = left.get(current);
    const b = right.get(current);
    if (!a || !b) {
      diffs.push({ key: current, kind: "missing", playwright: a ?? null, turbosheet: b ?? null });
      continue;
    }
    if (a.outcome !== b.outcome) {
      diffs.push({ key: current, kind: "outcome", playwright: a, turbosheet: b });
    } else if (a.retries !== b.retries) {
      diffs.push({ key: current, kind: "retries", playwright: a, turbosheet: b });
    }
  }

  const allowed = (diff) =>
    flakes.some(
      (flake) =>
        flake.key === diff.key &&
        flake.playwright === diff.playwright?.outcome &&
        flake.turbosheet === diff.turbosheet?.outcome &&
        typeof flake.evidence === "string" &&
        flake.evidence.length > 0,
    );

  return { checked: keys.length, diffs: diffs.filter((diff) => !allowed(diff)) };
}

if (isMain(import.meta.url)) {
  const input = JSON.parse(process.argv[2] ?? "{}");
  const result = compare(input.playwright ?? [], input.turbosheet ?? [], input.flakes ?? []);
  console.log(JSON.stringify(result, null, 2));
  if (result.diffs.length > 0) process.exitCode = 1;
}
