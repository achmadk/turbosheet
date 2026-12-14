import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const home = process.env.TURBOSHEET_HOME;
if (!home) throw new Error("TURBOSHEET_HOME is not set; the parity shim needs the repository root");

const api = await import(pathToFileURL(join(home, "packages/test/src/index.ts")).href);
const native = createRequire(join(home, "index.js"))(join(home, "index.js"));

export const expect = api.expect;
export const describe = api.describe;
export const beforeAll = api.beforeAll;
export const afterAll = api.afterAll;
export const beforeEach = api.beforeEach;
export const afterEach = api.afterEach;

// Playwright test files call describe and hooks as properties of `test`.
export const test = Object.assign((...args) => api.test(...args), api.test, {
  describe: api.describe,
  beforeAll: api.beforeAll,
  afterAll: api.afterAll,
  beforeEach: api.beforeEach,
  afterEach: api.afterEach,
});

export function defineConfig(config) {
  return config;
}

export const devices = native.devices();
// Playwright type-only exports survive Node's type stripping as value imports.
export const Page = undefined;
