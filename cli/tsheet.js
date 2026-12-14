#!/usr/bin/env node

const { existsSync } = require("fs");
const { join } = require("path");
const { spawnSync } = require("child_process");
const { ConfigError, projectsFor, resolveConfig } = require("./config");
const { startWebServer } = require("./web-server");

const args = process.argv.slice(2);
const command = args[0];

const COMMANDS = {
  test: runTest,
  install: runInstall,
  devices: runDevices,
  "show-trace": (args) => require("./show-trace").showTrace(args),
  "export-trace": (args) => require("./export-trace").exportTrace(args),
  codegen: runCodegen,
  debug: runDebug,
  migrate: runMigrate,
  init: runInit,
  help: showHelp,
};

async function main() {
  if (command === "--version" || command === "-V") {
    console.log(`tsheet ${require("../package.json").version}`);
    return;
  }

  if (!command) {
    showHelp();
    return;
  }

  const handler = COMMANDS[command];
  if (!handler) {
    console.error(`Unknown command: ${command}`);
    console.error(`Run 'tsheet help' for usage information`);
    process.exit(1);
    return;
  }

  try {
    await handler(args.slice(1));
  } catch (e) {
    console.error(`Error: ${e.message}`);
    process.exit(1);
  }
}

function showHelp() {
  console.log(`
TurboSheet CLI - Browser automation and test runner

Usage: tsheet <command> [options]

Commands:
  test [files...]        Run tests (default: all .tsheet.ts files)
  install [browser]     Install browser (chromium, firefox, webkit)
  devices                List available device presets
  show-trace <file>     Open trace file in viewer
  codegen [--url <url>]  Record test actions to file
  debug [--url <url>]    Interactive debug session
  migrate <from>        Migrate tests from (playwright|cypress|puppeteer)
  init                  Write tsheet.config.ts
  help                  Show this help

Test Options:
${testOptionLines()}

Examples:
  tsheet test
  tsheet test --reporter html --workers 4
  tsheet install chromium
  tsheet codegen --url https://example.com
  tsheet init --ci github
`);
}

const TEST_OPTIONS = [
  ["reporter", "<type>", "Reporter: dot, line, list, json, html, github, junit"],
  ["workers", "<n>", "Number of parallel workers (default: 1)"],
  ["retries", "<n>", "Retry failed tests n times"],
  ["timeout", "<ms>", "Test timeout in milliseconds"],
  ["project", "<name>", "Run tests matching the specified project"],
];

const TEST_FLAGS = TEST_OPTIONS.map(([name]) => name);

function testOptionLines() {
  return TEST_OPTIONS.map(
    ([name, value, description]) => `  --${name} ${value}`.padEnd(24) + description,
  ).join("\n");
}

function parseTestArgs(args) {
  const parsed = { patterns: [] };
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === "--help" || arg === "-h") {
      parsed.help = true;
      continue;
    }
    if (!arg.startsWith("-")) {
      parsed.patterns.push(arg);
      continue;
    }

    const [flag, inline] = arg.split("=", 2);
    const name = flag.replace(/^--/, "");
    if (!TEST_FLAGS.includes(name)) throw new ConfigError(`unknown option '${arg}'`);
    const value = inline !== undefined ? inline : args[++index];
    if (value === undefined || value.startsWith("-")) {
      throw new ConfigError(`${flag} requires a value`);
    }
    if (name === "workers" || name === "retries" || name === "timeout") {
      const number = Number(value);
      if (!Number.isInteger(number))
        throw new ConfigError(`${flag} expects a number, got '${value}'`);
      parsed[name] = number;
    } else {
      parsed[name] = value;
    }
  }
  return parsed;
}

async function runTest(args) {
  const parsed = parseTestArgs(args);
  if (parsed.help) {
    showTestHelp();
    return;
  }

  const overrides = {};
  for (const key of ["reporter", "workers", "retries", "timeout"]) {
    if (parsed[key] !== undefined) overrides[key] = parsed[key];
  }
  const { config } = await resolveConfig({ overrides });
  const projects = projectsFor(config, parsed.project);

  if (projects.length > 1 && (config.reporter === "html" || config.reporter === "junit")) {
    throw new ConfigError(`${config.reporter} cannot merge across projects; use json or list`);
  }

  const binary = findRustBinary();
  if (!binary) {
    console.error(
      "tsheet test is not available in this build: the Phase 0 runner is being rebuilt " +
        "without the old string-evaluation path. See openspec/changes/phase-0-honest-spine. " +
        "Set TURBOSHEET_BIN to the Rust tsheet binary or build it with cargo.",
    );
    process.exit(1);
  }

  const patterns =
    parsed.patterns.length > 0
      ? parsed.patterns
      : config.testMatch.map((pattern) => join(config.testDir, pattern));
  const json = config.reporter === "json";
  const documents = [];
  let status = 0;
  let server = null;

  try {
    if (config.webServer) server = await startWebServer(config.webServer, process.cwd());

    for (const project of projects) {
      if (!json && projects.length > 1) console.log(`\n[${project.name}]`);
      const flags = [
        ...patterns,
        "--reporter",
        config.reporter,
        "--workers",
        String(config.workers),
        "--retries",
        String(project.retries),
        "--timeout",
        String(project.timeout),
        "--project",
        project.name,
      ];
      const result = spawnSync(binary, ["test", ...flags], {
        encoding: json ? "utf8" : undefined,
        stdio: json ? ["ignore", "pipe", "pipe"] : "inherit",
        env: {
          ...process.env,
          TURBOSHEET_PROJECT: project.name,
          TURBOSHEET_USE: JSON.stringify(expandUse(project.use)),
        },
      });
      if (result.error) throw new Error(`failed to run ${binary}: ${result.error.message}`);

      if (json) {
        if (result.stderr) process.stderr.write(result.stderr);
        try {
          documents.push(JSON.parse(result.stdout));
        } catch {
          if (result.stdout) process.stdout.write(result.stdout);
          throw new Error(`project '${project.name}' did not produce JSON output`);
        }
      }
      if ((result.status ?? 1) !== 0) status = result.status ?? 1;
    }
  } finally {
    if (server) await server.stop();
  }

  if (json) {
    process.stdout.write(
      projects.length === 1 ? `${JSON.stringify(documents[0], null, 2)}\n` : mergeJson(documents),
    );
  }
  if (status !== 0) process.exitCode = status;
}

function expandUse(use) {
  // shortcut: hasTouch/isMobile are not applied to the context; add them to ContextOptions when a device needs them.
  if (!use.device) return use;
  const devices = require("..").devices();
  const device = devices.find((entry) => entry.name === use.device);
  if (!device) throw new ConfigError(`unknown device '${use.device}'`);
  const { device: _device, ...rest } = use;
  return {
    ...rest,
    viewport: device.viewport,
    userAgent: device.userAgent,
    deviceScaleFactor: device.deviceScaleFactor,
  };
}

function mergeJson(documents) {
  const results = documents.flatMap((document) => document.results);
  const summary = {
    total: results.length,
    passed: 0,
    failed: 0,
    timedOut: 0,
    skipped: 0,
    fixme: 0,
    expectedFailure: 0,
    flaky: 0,
    interrupted: 0,
    durationMs: 0,
  };
  for (const result of results) {
    summary.durationMs += result.durationMs || 0;
    if (result.outcome in summary) summary[result.outcome] += 1;
  }
  return `${JSON.stringify({ summary, results }, null, 2)}\n`;
}

function showTestHelp() {
  console.log(`
Usage: tsheet test [files or globs...] [options]

Options:
${testOptionLines()}
`);
}

function findRustBinary() {
  const fromEnv = process.env.TURBOSHEET_BIN;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;

  const root = join(__dirname, "..");
  for (const candidate of ["target/debug/tsheet", "target/release/tsheet"]) {
    const path = join(root, candidate);
    if (existsSync(path)) return path;
  }
  return null;
}

async function runInstall(args) {
  const TURBOSHEET = require("..");
  const browser = args[0] || "chromium";
  console.log(`Installing ${browser}...`);

  try {
    const path = await TURBOSHEET.install(browser);
    console.log(`Successfully installed ${browser} to ${path}`);
  } catch (e) {
    console.error(`Failed to install ${browser}:`, e.message);
    throw e;
  }
}

async function runDevices() {
  const TURBOSHEET = require("..");
  const devices = TURBOSHEET.devices();

  console.log(`\nAvailable device presets (${devices.length}):\n`);
  console.log("Name                    viewport         mobile  touch");
  console.log("─".repeat(60));

  for (const d of devices.slice(0, 20)) {
    const v = d.viewport;
    console.log(
      `${d.name.padEnd(24)} ${v.width}x${v.height}     ${d.isMobile ? "✓" : ""}    ${d.hasTouch ? "✓" : ""}`,
    );
  }

  if (devices.length > 20) {
    console.log(`\n... and ${devices.length - 20} more devices`);
  }

  console.log("\nUse: test.use(devices['<name>'])");
}

async function runCodegen(args) {
  const { runRecording } = require("./codegen/browser-recorder");
  await runRecording(args);
}

async function runDebug(args) {
  const { runDebug: run } = require("./debug/cli");
  await run(args);
}

async function runMigrate(args) {
  const { runMigrate: doMigrate } = require("./migrate");
  await doMigrate(args);
}

async function runInit() {
  const { existsSync } = require("fs");
  const candidates = [
    "tsheet.config.ts",
    "tsheet.config.mts",
    "tsheet.config.js",
    "tsheet.config.mjs",
    "tsheet.config.cjs",
  ];
  const existing = candidates.find((name) => existsSync(join(process.cwd(), name)));
  if (existing) throw new Error(`refusing to overwrite existing ${existing}`);

  const { initProject } = require("./init");
  await initProject(process.cwd());
  console.log("\nNext: npx tsheet test");
}

main().catch((e) => {
  console.error("Fatal error:", e.message);
  process.exit(1);
});
