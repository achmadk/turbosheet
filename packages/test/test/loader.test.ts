import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { CollectionFailure, loadFile } from "../src/loader.ts";
import { getRegistry } from "../src/index.ts";

const fixtures = resolve("packages/test/fixtures");
let tempDir = "";

beforeAll(async () => {
  tempDir = await mkdtemp(join(tmpdir(), "turbosheet-loader-"));
});

afterAll(async () => {
  if (tempDir) await rm(tempDir, { recursive: true, force: true });
});

describe("real module loading", () => {
  it("loads a static import and keeps the imported function live", async () => {
    const loaded = await loadFile(join(fixtures, "static-import/static-import.tsheet.ts"));
    expect(loaded.tests.map((test) => test.name)).toEqual(["static import is callable"]);

    const test = getRegistry().tests[0];
    await test?.function({});
  });

  it("waits for top-level await before registering tests", async () => {
    const loaded = await loadFile(join(fixtures, "top-level-await.tsheet.ts"));
    expect(loaded.tests.map((test) => test.name)).toEqual(["top-level await value is available"]);

    const test = getRegistry().tests[0];
    await test?.function({});
  });

  it("shares mutable module-level state between tests", async () => {
    const loaded = await loadFile(join(fixtures, "module-state.tsheet.ts"));
    expect(loaded.tests.map((test) => test.name)).toEqual([
      "first mutation",
      "second test sees the mutation",
    ]);

    const [first, second] = getRegistry().tests;
    await first?.function({});
    await second?.function({});
  });

  it("replaces the previous file's registrations on load", async () => {
    await loadFile(join(fixtures, "module-state.tsheet.ts"));
    await loadFile(join(fixtures, "top-level-await.tsheet.ts"));
    expect(getRegistry().tests.map((test) => test.definition.name)).toEqual([
      "top-level await value is available",
    ]);
  });
});

describe("unsupported and broken files fail closed", () => {
  it("reports JSX as a file-level transform failure", async () => {
    const file = await fixture(
      "component.tsx",
      `import { test } from "@turbosheet/test";\nconst element = <div />;\ntest("jsx", () => {});\n`,
    );
    const failure = await loadFailure(file);
    expect(failure.kind).toBe("transform");
    expect(failure.message).toContain("Unsupported syntax");
    expect(failure.message).toContain("component.tsx");
  });

  it("reports decorators as a file-level transform failure", async () => {
    const file = await fixture(
      "decorated.ts",
      `import { test } from "@turbosheet/test";\n@sealed\nclass Example {}\ntest("decorated", () => {});\n`,
    );
    const failure = await loadFailure(file);
    expect(failure.kind).toBe("transform");
    expect(failure.message).toContain("Unsupported syntax");
  });

  it("reports a syntax error as a parse failure", async () => {
    const file = await fixture("syntax-error.ts", `const = ;\n`);
    const failure = await loadFailure(file);
    expect(failure.kind).toBe("parse");
  });

  it("reports a top-level throw as a collection failure", async () => {
    const file = await fixture("top-level-throw.ts", `throw new Error("top-level boom");\n`);
    const failure = await loadFailure(file);
    expect(failure.kind).toBe("topLevelThrow");
    expect(failure.message).toContain("top-level boom");
  });

  it("reports a file that registers no tests instead of passing", async () => {
    const file = await fixture("empty.ts", `export const nothing = true;\n`);
    const failure = await loadFailure(file);
    expect(failure.kind).toBe("noTests");
    expect(failure.message).toContain("no tests were collected");
  });
});

async function fixture(name: string, source: string): Promise<string> {
  const file = join(tempDir, name);
  await writeFile(file, source, "utf8");
  return file;
}

async function loadFailure(file: string): Promise<CollectionFailure> {
  try {
    await loadFile(file);
  } catch (error) {
    if (error instanceof CollectionFailure) return error;
    throw error;
  }
  throw new Error(`expected ${file} to fail collection`);
}
