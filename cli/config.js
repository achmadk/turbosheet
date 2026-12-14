const { existsSync, readFileSync, rmSync, writeFileSync } = require("fs");
const { join, dirname, basename } = require("path");
const { pathToFileURL } = require("url");
const { stripTypeScriptTypes } = require("module");

const DEFAULT_CONFIG = {
  testDir: "./tests",
  testMatch: ["**/*.tsheet.ts", "**/*.tsheet.spec.ts"],
  outputDir: "./test-results",
  workers: 1,
  retries: 0,
  timeout: 30000,
  reporter: "list",
  fullyParallel: false,
  forbidOnly: false,
  forbidDescribeOnly: false,
  projects: [],
  use: {},
  webServer: null,
};

const REPORTERS = new Set(["list", "line", "dot", "json", "html", "junit", "github"]);
const USE_KEYS = new Set([
  "browser",
  "viewport",
  "device",
  "userAgent",
  "locale",
  "colorScheme",
  "timezone",
  "baseURL",
]);

class ConfigError extends Error {}

/** Resolve the effective config: defaults < file < env < CLI. */
async function resolveConfig({ cwd = process.cwd(), overrides = {} } = {}) {
  const loaded = await loadConfigFile(cwd);
  const config = { ...DEFAULT_CONFIG, ...(loaded ? loaded.config : {}) };
  applyEnv(config);
  applyOverrides(config, overrides);
  validateConfig(config, loaded ? loaded.file : "config");
  return { config, file: loaded ? loaded.file : null };
}

async function loadConfigFile(cwd) {
  const candidates = [
    "tsheet.config.ts",
    "tsheet.config.mts",
    "tsheet.config.js",
    "tsheet.config.mjs",
    "tsheet.config.cjs",
  ];
  for (const name of candidates) {
    const file = join(cwd, name);
    if (existsSync(file)) return { file, config: await loadModule(file) };
  }

  const pkgPath = join(cwd, "package.json");
  if (existsSync(pkgPath)) {
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
    if (pkg["tsheet-config"]) return { file: pkgPath, config: pkg["tsheet-config"] };
  }
  return null;
}

async function loadModule(file) {
  const extension = file.slice(file.lastIndexOf("."));
  try {
    if (extension === ".cjs") {
      delete require.cache[require.resolve(file)];
      return pickDefault(require(file));
    }
    if (extension === ".ts" || extension === ".mts") {
      return pickDefault(await importStripped(file));
    }
    return pickDefault(await import(`${pathToFileURL(file).href}?t=${Date.now()}`));
  } catch (error) {
    if (error instanceof ConfigError) throw error;
    throw new ConfigError(`cannot load ${file}: ${error.message}`);
  }
}

function pickDefault(module) {
  return module && module.default !== undefined ? module.default : module;
}

async function importStripped(file) {
  if (typeof stripTypeScriptTypes !== "function") {
    throw new ConfigError(
      `cannot load ${file}: TypeScript configs need Node >= 22.13 ` +
        `(running ${process.version}); use tsheet.config.mjs instead`,
    );
  }
  const source = readFileSync(file, "utf8");
  let stripped;
  try {
    stripped = stripTypeScriptTypes(source, { mode: "strip" });
  } catch (error) {
    throw new ConfigError(`cannot load ${file}: ${error.message}`);
  }

  const temporary = join(dirname(file), `.${basename(file)}.${process.pid}.mjs`);
  try {
    writeFileSync(temporary, stripped);
    return await import(`${pathToFileURL(temporary).href}?t=${Date.now()}`);
  } finally {
    rmSync(temporary, { force: true });
  }
}

function applyEnv(config) {
  const numbers = {
    TSHEET_WORKERS: "workers",
    TSHEET_RETRIES: "retries",
    TSHEET_TIMEOUT: "timeout",
  };
  if (process.env.TSHEET_TEST_DIR) config.testDir = process.env.TSHEET_TEST_DIR;
  if (process.env.TSHEET_REPORTER) config.reporter = process.env.TSHEET_REPORTER;
  for (const [name, key] of Object.entries(numbers)) {
    if (process.env[name] === undefined) continue;
    const value = Number(process.env[name]);
    if (!Number.isInteger(value)) {
      throw new ConfigError(`${name} must be an integer, got '${process.env[name]}'`);
    }
    config[key] = value;
  }
}

function applyOverrides(config, overrides) {
  for (const key of ["workers", "retries", "timeout", "reporter"]) {
    if (overrides[key] !== undefined) config[key] = overrides[key];
  }
}

function validateConfig(config, file) {
  const fail = (field, message) => {
    throw new ConfigError(`${file}: ${field} ${message}`);
  };

  for (const key of Object.keys(config)) {
    if (!(key in DEFAULT_CONFIG)) fail(key, "is not a known config field");
  }

  for (const key of ["testDir", "outputDir"]) {
    if (typeof config[key] !== "string" || !config[key].trim()) {
      fail(key, "must be a non-empty string");
    }
  }
  if (
    !Array.isArray(config.testMatch) ||
    config.testMatch.length === 0 ||
    config.testMatch.some((pattern) => typeof pattern !== "string" || !pattern.trim())
  ) {
    fail("testMatch", "must be a non-empty array of glob strings");
  }
  if (!Number.isInteger(config.workers) || config.workers < 1) {
    fail("workers", "must be an integer >= 1");
  }
  if (!Number.isInteger(config.retries) || config.retries < 0) {
    fail("retries", "must be an integer >= 0");
  }
  if (!Number.isInteger(config.timeout) || config.timeout < 1) {
    fail("timeout", "must be an integer > 0");
  }
  if (!REPORTERS.has(config.reporter)) {
    fail("reporter", `must be one of ${[...REPORTERS].join(", ")}`);
  }
  for (const key of ["fullyParallel", "forbidOnly", "forbidDescribeOnly"]) {
    if (typeof config[key] !== "boolean") fail(key, "must be a boolean");
  }
  validateUse(config.use, "use", fail);
  if (config.webServer !== null) validateWebServer(config.webServer, fail);
  if (!Array.isArray(config.projects)) fail("projects", "must be an array");

  const names = new Set();
  config.projects.forEach((project, index) => {
    const field = `projects[${index}]`;
    if (!project || typeof project !== "object" || Array.isArray(project)) {
      fail(field, "must be an object");
    }
    for (const key of Object.keys(project)) {
      if (!["name", "use", "retries", "timeout"].includes(key)) {
        fail(`${field}.${key}`, "is not a known project field");
      }
    }
    if (typeof project.name !== "string" || !project.name.trim()) {
      fail(`${field}.name`, "must be a non-empty string");
    }
    if (names.has(project.name)) fail(`${field}.name`, `duplicates '${project.name}'`);
    names.add(project.name);
    if (project.use !== undefined) validateUse(project.use, `${field}.use`, fail);
    if (
      project.retries !== undefined &&
      (!Number.isInteger(project.retries) || project.retries < 0)
    ) {
      fail(`${field}.retries`, "must be an integer >= 0");
    }
    if (
      project.timeout !== undefined &&
      (!Number.isInteger(project.timeout) || project.timeout < 1)
    ) {
      fail(`${field}.timeout`, "must be an integer > 0");
    }
  });
}

function validateUse(use, field, fail) {
  if (!use || typeof use !== "object" || Array.isArray(use)) fail(field, "must be an object");
  for (const key of Object.keys(use)) {
    if (!USE_KEYS.has(key)) fail(`${field}.${key}`, "is not a known use field");
  }
  if (use.browser !== undefined && use.browser !== "chromium") {
    fail(`${field}.browser`, "only 'chromium' is supported");
  }
  for (const key of ["device", "userAgent", "locale", "colorScheme", "timezone", "baseURL"]) {
    if (use[key] !== undefined && (typeof use[key] !== "string" || !use[key].trim())) {
      fail(`${field}.${key}`, "must be a non-empty string");
    }
  }
  if (use.viewport !== undefined) {
    const viewport = use.viewport;
    if (
      !viewport ||
      typeof viewport !== "object" ||
      !Number.isInteger(viewport.width) ||
      !Number.isInteger(viewport.height) ||
      viewport.width < 1 ||
      viewport.height < 1
    ) {
      fail(`${field}.viewport`, "must be { width, height } with positive integers");
    }
  }
}

function validateWebServer(server, fail) {
  if (!server || typeof server !== "object" || Array.isArray(server)) {
    fail("webServer", "must be an object");
  }
  for (const key of Object.keys(server)) {
    if (!["command", "url", "timeout", "reuseExistingServer", "env"].includes(key)) {
      fail(`webServer.${key}`, "is not a known webServer field");
    }
  }
  if (typeof server.command !== "string" || !server.command.trim()) {
    fail("webServer.command", "must be a non-empty string");
  }
  if (typeof server.url !== "string" || !server.url.trim()) {
    fail("webServer.url", "must be a non-empty string");
  }
  if (server.timeout !== undefined && (!Number.isInteger(server.timeout) || server.timeout < 1)) {
    fail("webServer.timeout", "must be an integer > 0");
  }
  if (server.reuseExistingServer !== undefined && typeof server.reuseExistingServer !== "boolean") {
    fail("webServer.reuseExistingServer", "must be a boolean");
  }
  if (server.env !== undefined) {
    if (!server.env || typeof server.env !== "object" || Array.isArray(server.env)) {
      fail("webServer.env", "must be an object of strings");
    }
    for (const [key, value] of Object.entries(server.env)) {
      if (typeof value !== "string") fail(`webServer.env.${key}`, "must be a string");
    }
  }
}

/** Expand config.projects, applying global `use` and defaults. */
function projectsFor(config, filter) {
  const declared = config.projects.length > 0 ? config.projects : [{ name: "default", use: {} }];
  const projects = declared.map((project) => ({
    name: project.name,
    use: { ...config.use, ...project.use },
    retries: project.retries ?? config.retries,
    timeout: project.timeout ?? config.timeout,
  }));

  if (!filter) return projects;
  const selected = projects.filter((project) => project.name === filter);
  if (selected.length === 0) {
    throw new ConfigError(
      `unknown project '${filter}'; available: ${projects.map((p) => p.name).join(", ")}`,
    );
  }
  return selected;
}

module.exports = {
  ConfigError,
  DEFAULT_CONFIG,
  projectsFor,
  resolveConfig,
  validateConfig,
};
