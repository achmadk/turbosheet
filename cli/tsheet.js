#!/usr/bin/env node

const { existsSync } = require("fs");
const { join } = require("path");
const { spawnSync } = require("child_process");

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
TurboSheet CLI - High-performance browser automation

Usage: tsheet <command> [options]

Commands:
  test [files...]        Run tests (default: all .tsheet.ts files)
  install [browser]     Install browser (chromium, firefox, webkit)
  devices                List available device presets
  show-trace <file>     Open trace file in viewer
  codegen [--url <url>]  Record test actions to file
  debug [--url <url>]    Interactive debug session
  migrate <from>        Migrate tests from (playwright|cypress|puppeteer)
  init [--ci <type>]    Initialize project (github|gitlab|jenkins)
  help                  Show this help

Test Options:
  --reporter <type>     Reporter: dot, line, list, json, html, github, junit
  --workers <n>         Number of parallel workers (default: 1)
  --retries <n>         Retry failed tests n times
  --timeout <ms>        Test timeout in milliseconds
  --grep <pattern>      Only run tests matching pattern
  --shard <n>/<m>      Run shard n of m (for CI)
  --headed              Run tests in headed mode (visible browser window)
  --browser <type>      Browser engine: chromium, firefox, webkit (default: chromium)
  --output <dir>        Output directory for test results, reports, and screenshots
  --update-snapshots    Update expected snapshot files
  --project <name>      Run tests matching the specified project

Examples:
  tsheet test
  tsheet test --reporter html --workers 4
  tsheet install chromium
  tsheet codegen --url https://example.com
  tsheet init --ci github
`);
}

async function runTest(args) {
  if (args.includes("--help") || args.includes("-h")) {
    showTestHelp();
    return;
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

  const result = spawnSync(binary, ["test", ...args], { stdio: "inherit" });
  if (result.error) {
    console.error(`Failed to run ${binary}: ${result.error.message}`);
    process.exit(1);
  }
  process.exit(result.status ?? 1);
}

function showTestHelp() {
  console.log(`
Usage: tsheet test [files or globs...] [options]

Options:
  --reporter <type>     Reporter: dot, line, list, json, html, github, junit
  --workers <n>         Number of parallel workers (default: 1)
  --retries <n>         Retry failed tests n times
  --timeout <ms>        Test timeout in milliseconds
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

async function runInit(args) {
  let ci = "github";
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--ci" && i + 1 < args.length) ci = args[++i];
  }

  console.log(`Initializing TurboSheet project with ${ci} CI...`);

  const templateDir = join(__dirname, "templates");
  console.log("\nNote: Full init implementation requires template files");
  console.log(`Templates would be copied from: ${templateDir}`);
}

main().catch((e) => {
  console.error("Fatal error:", e.message);
  process.exit(1);
});
