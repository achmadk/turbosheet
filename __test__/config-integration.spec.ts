import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vite-plus/test";

const root = resolve(__dirname, "..");
const fixture = join(root, "test-config");
const binary = [
  process.env.TURBOSHEET_BIN,
  join(root, "target/debug/tsheet"),
  join(root, "target/release/tsheet"),
].find((path) => path && existsSync(path));

describe("config integration", () => {
  it.skipIf(!binary)("runs every project with its own use options", () => {
    const output = execFileSync("node", [join(root, "cli/tsheet.js"), "test"], {
      cwd: fixture,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    const report = JSON.parse(output) as {
      summary: { total: number; passed: number };
      results: Array<{ project: string | null; outcome: string }>;
    };

    expect(report.summary.total).toBe(8);
    expect(report.summary.passed).toBe(8);
    expect(
      [...new Set(report.results.map((result) => result.project))].sort((a, b) =>
        String(a).localeCompare(String(b)),
      ),
    ).toEqual(["small", "wide"]);
    expect(report.results.every((result) => result.outcome === "passed")).toBe(true);
  });

  it.skipIf(!binary)("filters a single project with --project", () => {
    const output = execFileSync(
      "node",
      [join(root, "cli/tsheet.js"), "test", "--project", "wide"],
      { cwd: fixture, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
    const report = JSON.parse(output) as {
      summary: { total: number; passed: number };
      results: Array<{ project: string | null; outcome: string }>;
    };

    expect(report.summary.total).toBe(4);
    expect(report.summary.passed).toBe(4);
    expect([...new Set(report.results.map((result) => result.project))]).toEqual(["wide"]);
  });

  it.skipIf(!binary)("rejects a reporter it cannot merge across projects", () => {
    const run = () =>
      execFileSync("node", [join(root, "cli/tsheet.js"), "test", "--reporter", "html"], {
        cwd: fixture,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });

    expect(run).toThrow(/cannot merge across projects; use json or list/);
  });
});
