import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";

const root = resolve(__dirname, "..");
const cli = join(root, "cli/tsheet.js");
const directories: string[] = [];
const { resolveConfig } = createRequire(import.meta.url)(join(root, "cli/config.js")) as {
  resolveConfig: (options: {
    cwd: string;
  }) => Promise<{ config: { projects: Array<{ name: string }> } }>;
};

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("tsheet init", () => {
  it("writes a loadable config and refuses to overwrite it", async () => {
    const directory = mkdtempSync(join(tmpdir(), "tsheet-init-"));
    directories.push(directory);

    const shim = join(directory, "node_modules/turbosheet");
    mkdirSync(shim, { recursive: true });
    writeFileSync(
      join(shim, "package.json"),
      JSON.stringify({ name: "turbosheet", main: "index.js" }),
    );
    writeFileSync(join(shim, "index.js"), "exports.defineConfig = (config) => config;\n");

    const output = execFileSync("node", [cli, "init"], {
      cwd: directory,
      encoding: "utf8",
    });
    expect(output).toContain("tsheet.config.ts");

    const content = readFileSync(join(directory, "tsheet.config.ts"), "utf8");
    expect(content).toContain("import { defineConfig } from 'turbosheet'");
    expect(content).toContain("export default defineConfig({");

    const { config } = await resolveConfig({ cwd: directory });
    expect(config.projects[0].name).toBe("chromium");

    expect(() => execFileSync("node", [cli, "init"], { cwd: directory, stdio: "pipe" })).toThrow(
      /refusing to overwrite/,
    );
  });
});
