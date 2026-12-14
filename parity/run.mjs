import { existsSync } from "node:fs";
import { join } from "node:path";
import { checkoutDir, readJson, root, run, suiteByName } from "./lib.mjs";

function parseJson(label, stdout) {
  const start = stdout.indexOf("{");
  if (start < 0) throw new Error(`${label} printed no JSON report`);
  try {
    return JSON.parse(stdout.slice(start));
  } catch (error) {
    throw new Error(`${label} printed invalid JSON: ${error.message}`);
  }
}

export function runPlaywright(suite, dir) {
  const result = run(
    "npx",
    ["--no-install", "playwright", "test", `--project=${suite.project}`, "--reporter=json"],
    { cwd: dir, allowFailure: true, timeout: 900_000 },
  );
  return { report: parseJson("playwright", result.stdout), status: result.status };
}

export function runTurbosheet(suite, dir) {
  const binary = process.env.TURBOSHEET_BIN ?? join(root, "target/debug/tsheet");
  if (!existsSync(binary)) {
    throw new Error(`TurboSheet binary not found at ${binary}; build it or set TURBOSHEET_BIN`);
  }
  const result = run(
    "node",
    [join(root, "cli/tsheet.js"), "test", "--project", suite.project, "--reporter", "json"],
    {
      cwd: dir,
      allowFailure: true,
      timeout: 900_000,
      env: {
        TURBOSHEET_HOME: root,
        TURBOSHEET_WORKER_ENTRY: join(root, "packages/test/src/main.ts"),
        TURBOSHEET_BIN: binary,
      },
    },
  );
  return { report: parseJson("turbosheet", result.stdout), status: result.status };
}

export function runSide(side, suiteName) {
  const suites = readJson(join(root, "parity/suites.json"));
  const suite = suiteByName(suites, suiteName);
  const dir = checkoutDir(suite);
  return side === "playwright" ? runPlaywright(suite, dir) : runTurbosheet(suite, dir);
}
