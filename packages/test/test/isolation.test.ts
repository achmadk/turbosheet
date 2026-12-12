import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { createTestApi, getRegistry, resetRegistry } from "../src/index.ts";
import {
  resetBrowserFactory,
  setBrowserFactory,
  type BrowserLike,
  type ContextLike,
  type PageLike,
} from "../src/browser.ts";
import { FixtureRuntime } from "../src/fixtures.ts";
import { executePlan } from "../src/runner.ts";
import type { ExecutionPlan, HookKind, PlannedHook } from "../src/protocol.ts";

const test = createTestApi();

beforeEach(() => {
  resetRegistry();
});

afterEach(() => {
  resetBrowserFactory();
});

describe("default test isolation", () => {
  it("gives each test a fresh context and page", async () => {
    const browser = new FakeBrowser();
    setBrowserFactory(async () => browser);

    test("first", async ({ page }) => {
      await (page as FakePage).goto("https://first.example");
      await (page as FakePage).setStorage("token", "first");
    });
    test("second", async ({ page }) => {
      expect(await (page as FakePage).url()).toBe("about:blank");
      expect(await (page as FakePage).getStorage("token")).toBeUndefined();
    });

    const shared = new FixtureRuntime();
    const first = await executePlan(planFor("first"), shared);
    const second = await executePlan(planFor("second"), shared);

    expect(first.outcome).toBe("passed");
    expect(second.outcome).toBe("passed");
    expect(browser.contexts).toHaveLength(2);
    expect(browser.contexts.every((context) => context.closed)).toBe(true);
    expect(browser.contexts[0]?.pages[0]?.closed).toBe(true);
    expect(browser.contexts[1]?.pages[0]?.closed).toBe(true);
  });

  it("keeps worker-scoped state across tests in the same worker", async () => {
    const browser = new FakeBrowser();
    setBrowserFactory(async () => browser);

    const fixtureTest = test.extend({
      workerCounter: [
        async (_fixtures, use) => {
          await use({ value: 0 });
        },
        { scope: "worker" },
      ],
    });

    fixtureTest("first", async ({ workerCounter }) => {
      (workerCounter as { value: number }).value += 1;
    });
    fixtureTest("second", async ({ workerCounter }) => {
      (workerCounter as { value: number }).value += 1;
      expect((workerCounter as { value: number }).value).toBe(2);
    });

    const shared = new FixtureRuntime();
    expect((await executePlan(planFor("first"), shared)).outcome).toBe("passed");
    expect((await executePlan(planFor("second"), shared)).outcome).toBe("passed");
    expect(browser.contexts).toHaveLength(0);
    await shared.teardownWorker();
  });
});

class FakeBrowser implements BrowserLike {
  [key: string]: unknown;
  readonly contexts: FakeContext[] = [];

  async newContext(): Promise<ContextLike> {
    const context = new FakeContext();
    this.contexts.push(context);
    return context;
  }

  async close(): Promise<void> {}
}

class FakeContext implements ContextLike {
  [key: string]: unknown;
  readonly pages: FakePage[] = [];
  closed = false;

  async newPage(): Promise<PageLike> {
    const page = new FakePage();
    this.pages.push(page);
    return page;
  }

  async close(): Promise<void> {
    this.closed = true;
  }
}

class FakePage implements PageLike {
  [key: string]: unknown;
  closed = false;
  private currentUrl = "about:blank";
  private readonly storage = new Map<string, string>();

  async goto(url: string): Promise<void> {
    this.currentUrl = url;
  }

  async url(): Promise<string> {
    return this.currentUrl;
  }

  async setStorage(key: string, value: string): Promise<void> {
    this.storage.set(key, value);
  }

  async getStorage(key: string): Promise<string | undefined> {
    return this.storage.get(key);
  }

  async close(): Promise<void> {
    this.closed = true;
  }
}

function planFor(name: string): ExecutionPlan {
  const definitions = getRegistry().collectedDefinitions();
  const definition = definitions.tests.find((candidate) => candidate.name === name);
  if (!definition) throw new Error(`unknown test ${name}`);

  const hooks = definitions.hooks;
  return {
    testId: definition.id,
    testName: definition.name,
    suitePath: definition.suitePath,
    filePath: "/tmp/example.tsheet.ts",
    project: null,
    modifier: definition.modifier,
    timeoutMs: 1_000,
    retry: 0,
    workerIndex: 0,
    beforeAll: orderedHooks(hooks, "beforeAll", definition.suitePath),
    beforeEach: orderedHooks(hooks, "beforeEach", definition.suitePath),
    afterEach: orderedHooks(hooks, "afterEach", definition.suitePath),
    afterAll: orderedHooks(hooks, "afterAll", definition.suitePath),
  };
}

function orderedHooks(
  hooks: Array<{ id: string; kind: HookKind; suitePath: string[] }>,
  kind: HookKind,
  testSuitePath: string[],
): PlannedHook[] {
  const matching = hooks.filter(
    (hook) =>
      hook.kind === kind &&
      testSuitePath.length >= hook.suitePath.length &&
      hook.suitePath.every((segment, index) => testSuitePath[index] === segment),
  );
  const childFirst = kind === "afterEach" || kind === "afterAll";
  matching.sort((left, right) =>
    childFirst
      ? right.suitePath.length - left.suitePath.length
      : left.suitePath.length - right.suitePath.length,
  );
  return matching.map((hook) => ({ id: hook.id, suitePath: hook.suitePath }));
}
