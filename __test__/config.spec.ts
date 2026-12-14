import { createRequire } from "node:module";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";

const require = createRequire(import.meta.url);

interface ConfigModule {
  ConfigError: new (message: string) => Error;
  resolveConfig: (options?: {
    cwd?: string;
    overrides?: Record<string, unknown>;
  }) => Promise<{ config: Record<string, unknown>; file: string | null }>;
  projectsFor: (
    config: Record<string, unknown>,
    filter?: string,
  ) => Array<{ name: string; use: Record<string, unknown>; retries: number; timeout: number }>;
}

const { ConfigError, resolveConfig, projectsFor } = require(
  join(__dirname, "..", "cli", "config.js"),
) as ConfigModule;

const directories: string[] = [];
const originalEnv = { ...process.env };

function workspace(files: Record<string, string> = {}): string {
  const directory = mkdtempSync(join(tmpdir(), "tsheet-config-"));
  directories.push(directory);
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(directory, name), content);
  }
  return directory;
}

async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ConfigError);
    return (error as Error).message;
  }
  throw new Error("expected the config to be rejected");
}

beforeEach(() => {
  for (const key of Object.keys(process.env)) {
    if (key.startsWith("TSHEET_")) delete process.env[key];
  }
});

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
  process.env = { ...originalEnv };
});

describe("config resolution", () => {
  it("uses defaults when no config exists", async () => {
    const { config, file } = await resolveConfig({ cwd: workspace() });
    expect(file).toBeNull();
    expect(config.workers).toBe(1);
    expect(config.testDir).toBe("./tests");
    expect(config.projects).toEqual([]);
  });

  it("loads a TypeScript config that calls defineConfig", async () => {
    const directory = workspace({
      "tsheet.config.ts": `
        const defineConfig = <T extends Record<string, unknown>>(config: T): T => config;
        const config: { workers: number; reporter: "json" } = { workers: 3, reporter: "json" };
        export default defineConfig({ ...config, timeout: 1234 });
      `,
    });

    const { config, file } = await resolveConfig({ cwd: directory });
    expect(file).toBe(join(directory, "tsheet.config.ts"));
    expect(config.workers).toBe(3);
    expect(config.reporter).toBe("json");
    expect(config.timeout).toBe(1234);
  });

  it("prefers CLI over env over file over defaults", async () => {
    const directory = workspace({
      "tsheet.config.mjs": "export default { workers: 2, timeout: 2000 };",
    });
    process.env.TSHEET_WORKERS = "4";
    process.env.TSHEET_TIMEOUT = "3000";

    const { config } = await resolveConfig({
      cwd: directory,
      overrides: { timeout: 5000 },
    });
    expect(config.workers).toBe(4);
    expect(config.timeout).toBe(5000);
    expect(config.retries).toBe(0);
  });

  it("loads package.json tsheet-config when no config file exists", async () => {
    const directory = workspace({
      "package.json": JSON.stringify({ name: "fixture", "tsheet-config": { workers: 2 } }),
    });

    const { config, file } = await resolveConfig({ cwd: directory });
    expect(file).toBe(join(directory, "package.json"));
    expect(config.workers).toBe(2);
  });

  it("names the file and field for a malformed value", async () => {
    const directory = workspace({
      "tsheet.config.mjs": "export default { workers: 'many' };",
    });
    const message = await failure(resolveConfig({ cwd: directory }));
    expect(message).toContain("tsheet.config.mjs");
    expect(message).toContain("workers");
  });

  it("rejects unknown fields instead of ignoring them", async () => {
    const directory = workspace({
      "tsheet.config.mjs": "export default { retires: 2 };",
    });
    const message = await failure(resolveConfig({ cwd: directory }));
    expect(message).toContain("retires");
    expect(message).toContain("not a known config field");
  });

  it("rejects duplicate project names", async () => {
    const directory = workspace({
      "tsheet.config.mjs": `export default { projects: [{ name: "a" }, { name: "a" }] };`,
    });
    const message = await failure(resolveConfig({ cwd: directory }));
    expect(message).toContain("projects[1].name");
    expect(message).toContain("duplicates 'a'");
  });
});

describe("project expansion", () => {
  it("creates one default project and merges use", () => {
    const projects = projectsFor({
      use: { viewport: { width: 1, height: 1 }, locale: "en" },
      projects: [
        { name: "one", use: { locale: "de" }, retries: 2 },
        { name: "two", timeout: 99 },
      ],
      retries: 1,
      timeout: 30,
    });
    expect(projects[0].name).toBe("one");
    expect(projects[0].use).toEqual({ viewport: { width: 1, height: 1 }, locale: "de" });
    expect(projects[0].retries).toBe(2);
    expect(projects[0].timeout).toBe(30);
    expect(projects[1].retries).toBe(1);
    expect(projects[1].timeout).toBe(99);
  });

  it("filters by name and lists the alternatives when unknown", () => {
    const config = {
      use: {},
      projects: [{ name: "one" }, { name: "two" }],
      retries: 0,
      timeout: 1,
    };
    expect(projectsFor(config, "two")).toHaveLength(1);
    expect(() => projectsFor(config, "three")).toThrow(
      "unknown project 'three'; available: one, two",
    );
  });
});
