import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vite-plus/test";

const root = resolve(__dirname, "..");
const corpus = join(root, "test-migration");
const frameworks = ["playwright", "cypress", "puppeteer"] as const;
const scratch = mkdtempSync(join(tmpdir(), "tsheet-migrate-"));
const runDir = join(corpus, "run");

function cli(args: string[], cwd = root) {
  return execFileSync("node", [join(root, "cli/tsheet.js"), ...args], {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
  rmSync(runDir, { recursive: true, force: true });
});

describe("migration corpus", () => {
  for (const framework of frameworks) {
    it(`migrates ${framework} sources to the checked-in output`, () => {
      const target = join(scratch, framework);
      mkdirSync(target, { recursive: true });
      for (const file of readdirSync(join(corpus, framework))) {
        const source = readFileSync(join(corpus, framework, file), "utf8");
        writeFileSync(join(target, file), source);
      }

      const output = cli(["migrate", framework, "--dir", target]);

      for (const file of readdirSync(target)) {
        const migrated = readFileSync(join(target, file), "utf8");
        const expectedName = file.replace(/\.(spec|cy|test)\.(ts|js)$/, ".tsheet.ts");
        const expected = readFileSync(join(corpus, "expected", framework, expectedName), "utf8");
        expect(migrated, `${framework}/${file}`).toBe(expected);
      }

      // The example uses an API we cannot express, so it must be reported.
      expect(output).toMatch(/Blocker: .* has no TurboSheet equivalent yet/);
    });

    it(`runs the migrated ${framework} scenario`, () => {
      // `example.*` carries an unexpressible API (reported as a blocker), so
      // only the fully migratable entry is executed.
      mkdirSync(runDir, { recursive: true });
      const source = readFileSync(join(corpus, "expected", framework, "pure.tsheet.ts"), "utf8");
      const file = join(runDir, `${framework}.tsheet.ts`);
      // The published name `tsheet` is not resolvable inside this repo; point the
      // copy at the workspace source so the migrated body is what gets executed.
      const entry = relative(dirname(file), join(root, "packages/test/src/index.ts"));
      writeFileSync(file, source.replace("from 'tsheet'", `from "./${entry}"`));

      const output = cli(["test", file]);
      expect(output).toMatch(/1 passed/);
    });
  }

  it("rejects an unsupported framework and names the supported set", () => {
    let stderr = "";
    try {
      cli(["migrate", "mocha", "--dir", corpus]);
    } catch (error) {
      stderr = String((error as { stderr?: string }).stderr ?? "");
    }
    expect(stderr).toContain("playwright");
    expect(stderr).toContain("cypress");
    expect(stderr).toContain("puppeteer");
  });

  it("writes nothing during a dry run", () => {
    const target = join(scratch, "dry");
    mkdirSync(target, { recursive: true });
    const source = readFileSync(join(corpus, "cypress", "pure.cy.js"), "utf8");
    writeFileSync(join(target, "pure.cy.js"), source);

    cli(["migrate", "cypress", "--dir", target, "--dry-run"]);

    expect(readFileSync(join(target, "pure.cy.js"), "utf8")).toBe(source);
  });
});
