import { beforeEach, describe, expect, it } from "vite-plus/test";
import {
  afterEach,
  createTestApi,
  describe as registerDescribe,
  getRegistry,
  resetRegistry,
} from "../src/index.ts";
import { FixtureRuntime } from "../src/fixtures.ts";
import { executePlan } from "../src/runner.ts";
import type { ExecutionPlan, HookKind, PlannedHook } from "../src/protocol.ts";

const test = createTestApi();

beforeEach(() => {
  resetRegistry();
});

describe("test-scoped fixtures", () => {
  it("creates a fresh value per test and tears down after afterEach", async () => {
    const events: string[] = [];
    let next = 0;

    registerDescribe("suite", () => {
      afterEach(() => {
        events.push("afterEach");
      });

      const fixtureTest = test.extend({
        value: async (_fixtures, use) => {
          const value = next;
          next += 1;
          events.push(`setup ${value}`);
          await use(value);
          events.push(`teardown ${value}`);
        },
      });

      fixtureTest("first", async ({ value }) => {
        events.push(`body ${String(value)}`);
      });
      fixtureTest("second", async ({ value }) => {
        events.push(`body ${String(value)}`);
      });
    });

    const shared = new FixtureRuntime();
    await executePlan(planFor("first"), shared);
    await executePlan(planFor("second"), shared);

    expect(events).toEqual([
      "setup 0",
      "body 0",
      "afterEach",
      "teardown 0",
      "setup 1",
      "body 1",
      "afterEach",
      "teardown 1",
    ]);
  });

  it("tears fixtures down in reverse setup order", async () => {
    const events: string[] = [];
    const fixtureTest = test.extend({
      first: async (_fixtures, use) => {
        events.push("first setup");
        await use("first");
        events.push("first teardown");
      },
      second: async (_fixtures, use) => {
        events.push("second setup");
        await use("second");
        events.push("second teardown");
      },
    });

    fixtureTest("uses both", async () => {});

    await executePlan(planFor("uses both"), new FixtureRuntime());
    expect(events).toEqual(["first setup", "second setup", "second teardown", "first teardown"]);
  });

  it("fails the test when fixture setup throws and tears down created fixtures", async () => {
    const events: string[] = [];
    const fixtureTest = test.extend({
      first: async (_fixtures, use) => {
        events.push("first setup");
        await use("first");
        events.push("first teardown");
      },
      second: async () => {
        throw new Error("fixture exploded");
      },
    });

    fixtureTest("never runs", async () => {
      events.push("body");
    });

    const result = await executePlan(planFor("never runs"), new FixtureRuntime());
    expect(result.outcome).toBe("failed");
    expect(result.error?.message).toBe("fixture exploded");
    expect(events).toEqual(["first setup", "first teardown"]);
  });
});

describe("worker-scoped fixtures", () => {
  it("sets up once, persists across tests, and tears down once", async () => {
    let setups = 0;
    let teardowns = 0;
    const fixtureTest = test.extend({
      counter: [
        async (_fixtures, use) => {
          setups += 1;
          const counter = { value: 0 };
          await use(counter);
          teardowns += 1;
        },
        { scope: "worker" },
      ],
    });

    fixtureTest("first", async ({ counter }) => {
      (counter as { value: number }).value += 1;
    });
    fixtureTest("second", async ({ counter }) => {
      (counter as { value: number }).value += 1;
      expect((counter as { value: number }).value).toBe(2);
    });

    const shared = new FixtureRuntime();
    const first = await executePlan(planFor("first"), shared);
    const second = await executePlan(planFor("second"), shared);
    expect(first.outcome).toBe("passed");
    expect(second.outcome).toBe("passed");
    expect(setups).toBe(1);

    await shared.teardownWorker();
    expect(teardowns).toBe(1);
  });

  it("makes a worker-scoped fixture available to a test-scoped fixture", async () => {
    const fixtureTest = test.extend({
      root: [
        async (_fixtures, use) => {
          await use(7);
        },
        { scope: "worker" },
      ],
      doubled: async ({ root }, use) => {
        await use((root as number) * 2);
      },
    });

    fixtureTest("uses dependency", async ({ doubled }) => {
      expect(doubled).toBe(14);
    });

    const result = await executePlan(planFor("uses dependency"), new FixtureRuntime());
    expect(result.outcome).toBe("passed");
  });
});

function planFor(name: string, options: { timeoutMs?: number } = {}): ExecutionPlan {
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
    timeoutMs: options.timeoutMs ?? 1_000,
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
