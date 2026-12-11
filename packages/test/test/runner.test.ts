import { beforeEach, describe, expect, it } from "vite-plus/test";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach as registerBeforeEach,
  createTestApi,
  describe as registerDescribe,
  getRegistry,
  resetRegistry,
} from "../src/index.ts";
import { FixtureRuntime } from "../src/fixtures.ts";
import { executePlan } from "../src/runner.ts";
import type { ExecutionPlan, HookKind, PlannedHook } from "../src/protocol.ts";

const test = createTestApi();
const runtime = () => new FixtureRuntime();

beforeEach(() => {
  resetRegistry();
});

describe("hook scope and ordering", () => {
  it("runs parent-first before hooks and child-first after hooks", async () => {
    const events: string[] = [];

    registerDescribe("parent", () => {
      beforeAll(() => {
        events.push("parent beforeAll");
      });
      registerBeforeEach(() => {
        events.push("parent beforeEach");
      });
      afterEach(() => {
        events.push("parent afterEach");
      });
      afterAll(() => {
        events.push("parent afterAll");
      });

      registerDescribe("child", () => {
        beforeAll(() => {
          events.push("child beforeAll");
        });
        registerBeforeEach(() => {
          events.push("child beforeEach");
        });
        afterEach(() => {
          events.push("child afterEach");
        });
        afterAll(() => {
          events.push("child afterAll");
        });
        test("works", () => {
          events.push("test");
        });
      });
    });

    const result = await executePlan(planFor("works"), runtime());
    expect(result.outcome).toBe("passed");
    expect(events).toEqual([
      "parent beforeAll",
      "child beforeAll",
      "parent beforeEach",
      "child beforeEach",
      "test",
      "child afterEach",
      "parent afterEach",
      "child afterAll",
      "parent afterAll",
    ]);
  });

  it("runs afterAll at most once per suite", async () => {
    let afterAllCount = 0;
    registerDescribe("suite", () => {
      afterAll(() => {
        afterAllCount += 1;
      });
      test("works", () => {});
    });

    const shared = runtime();
    const first = await executePlan(planFor("works", { includeBeforeAll: false }), shared);
    const second = await executePlan(planFor("works", { includeBeforeAll: false }), shared);

    expect(first.outcome).toBe("passed");
    expect(second.outcome).toBe("passed");
    expect(afterAllCount).toBe(1);
  });

  it("skips descendants when beforeAll fails and still runs afterAll once", async () => {
    const events: string[] = [];
    registerDescribe("parent", () => {
      beforeAll(() => {
        throw new Error("beforeAll exploded");
      });
      afterAll(() => {
        events.push("afterAll");
      });
      registerDescribe("child", () => {
        test("first", () => {
          events.push("first body");
        });
        test("second", () => {
          events.push("second body");
        });
      });
    });

    const shared = runtime();
    const first = await executePlan(planFor("first"), shared);
    const second = await executePlan(planFor("second"), shared);

    expect(first.outcome).toBe("skipped");
    expect(first.error?.message).toBe("beforeAll exploded");
    expect(second.outcome).toBe("skipped");
    expect(second.error?.message).toBe("beforeAll exploded");
    expect(events).toEqual(["afterAll"]);
  });

  it("fails the test when beforeEach throws and still runs afterEach", async () => {
    const events: string[] = [];
    registerDescribe("suite", () => {
      registerBeforeEach(() => {
        throw new Error("beforeEach exploded");
      });
      afterEach(() => {
        events.push("afterEach");
      });
      test("works", () => {
        events.push("body");
      });
    });

    const result = await executePlan(planFor("works"), runtime());
    expect(result.outcome).toBe("failed");
    expect(result.error?.message).toBe("beforeEach exploded");
    expect(events).toEqual(["afterEach"]);
  });

  it("fails the test when afterEach throws after a passing body", async () => {
    const events: string[] = [];
    registerDescribe("suite", () => {
      afterEach(() => {
        events.push("first afterEach");
        throw new Error("afterEach exploded");
      });
      afterEach(() => {
        events.push("second afterEach");
      });
      test("works", () => {
        events.push("body");
      });
    });

    const result = await executePlan(planFor("works"), runtime());
    expect(result.outcome).toBe("failed");
    expect(result.error?.message).toBe("afterEach exploded");
    expect(events).toEqual(["body", "first afterEach", "second afterEach"]);
  });
});

describe("expected failure and timeout classification", () => {
  it("reports expectedFailure when a test.fail body throws", async () => {
    test.fail("expected", () => {
      throw new Error("not today");
    });

    const result = await executePlan(planFor("expected"), runtime());
    expect(result.outcome).toBe("expectedFailure");
    expect(result.attempts[0]?.status).toBe("failed");
    expect(result.error?.message).toBe("not today");
  });

  it("reports failed when a test.fail body passes", async () => {
    test.fail("unexpected pass", () => {});

    const result = await executePlan(planFor("unexpected pass"), runtime());
    expect(result.outcome).toBe("failed");
    expect(result.error?.message).toBe("test was expected to fail but passed");
  });

  it("reports timedOut with the configured limit and awaited state", async () => {
    test("hangs", () => new Promise(() => {}));

    const result = await executePlan(planFor("hangs", { timeoutMs: 25 }), runtime());
    expect(result.outcome).toBe("timedOut");
    expect(result.error?.message).toContain("25ms");
    expect(result.error?.message).toContain("test body");
  });

  it("attributes a browser crash to the failing test", async () => {
    test("crashes", () => {
      throw new Error("Target closed");
    });

    const result = await executePlan(planFor("crashes"), runtime());
    expect(result.outcome).toBe("failed");
    expect(result.error?.message).toContain("browser crashed during test body");
  });
});

describe("skipped and fixme classification", () => {
  it("uses the protocol outcome names and never runs the body", async () => {
    let executed = 0;
    test.skip("skipped", () => {
      executed += 1;
    });
    test.fixme("fixme", () => {
      executed += 1;
    });

    const skipped = await executePlan(planFor("skipped"), runtime());
    const fixme = await executePlan(planFor("fixme"), runtime());

    expect(skipped.outcome).toBe("skipped");
    expect(fixme.outcome).toBe("fixme");
    expect(executed).toBe(0);
  });
});

function planFor(
  name: string,
  options: { timeoutMs?: number; includeBeforeAll?: boolean } = {},
): ExecutionPlan {
  const definitions = getRegistry().collectedDefinitions();
  const definition = definitions.tests.find((candidate) => candidate.name === name);
  if (!definition) throw new Error(`unknown test ${name}`);

  const hooks = definitions.hooks;
  const beforeAll =
    options.includeBeforeAll === false
      ? []
      : orderedHooks(hooks, "beforeAll", definition.suitePath);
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
    beforeAll,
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
