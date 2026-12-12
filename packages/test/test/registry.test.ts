import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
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

const test = createTestApi();

beforeEach(() => {
  resetRegistry();
});

describe("live registrations", () => {
  it("keeps closures, spies, and non-serializable values intact", async () => {
    let counter = 0;
    const spy = vi.fn(() => {
      counter += 1;
    });
    const map = new Map<string, unknown>([["key", { nested: true }]]);
    const symbol = Symbol("live");

    test("closure test", async () => {
      spy();
      map.set("second", { symbol });
      expect(counter).toBe(1);
    });

    const registered = getRegistry().tests[0];
    expect(registered).toBeDefined();
    expect(registered?.function).toBeInstanceOf(Function);
    expect(registered?.function).not.toBe(spy);

    await registered?.function({});

    expect(spy).toHaveBeenCalledTimes(1);
    expect(counter).toBe(1);
    expect(map.get("second")).toEqual({ symbol });
  });

  it("never calls Function.prototype.toString while registering or running", async () => {
    // oxlint-disable-next-line typescript/unbound-method -- restored onto the prototype, never invoked unbound
    const original = Function.prototype.toString;
    Function.prototype.toString = () => {
      throw new Error("source reconstruction is forbidden");
    };

    try {
      let observed = 0;
      test("closure without source", async () => {
        observed += 1;
      });

      const registered = getRegistry().tests[0];
      await registered?.function({});
      expect(observed).toBe(1);
    } finally {
      Function.prototype.toString = original;
    }
  });

  it("records suite paths and live hooks", () => {
    registerDescribe("outer", () => {
      registerBeforeEach(async () => {});
      registerDescribe("inner", () => {
        beforeAll(async () => {});
        afterEach(async () => {});
        test("nested", async () => {});
      });
      afterAll(async () => {});
    });

    const registry = getRegistry();
    expect(registry.tests[0]?.definition.suitePath).toEqual(["outer", "inner"]);
    expect(registry.hooks.map((hook) => hook.definition.kind)).toEqual([
      "beforeEach",
      "beforeAll",
      "afterEach",
      "afterAll",
    ]);
    expect(registry.hooks.every((hook) => hook.function instanceof Function)).toBe(true);
    expect(registry.suites.map((suite) => suite.path)).toEqual([["outer"], ["outer", "inner"]]);
  });
});

describe("modifier inheritance and focus", () => {
  it("skips a suite and all descendants", () => {
    registerDescribe.skip("skipped", () => {
      test("direct", async () => {});
      registerDescribe("child", () => {
        test("nested", async () => {});
      });
    });

    const definitions = getRegistry().collectedDefinitions().tests;
    expect(definitions.map((definition) => definition.modifier)).toEqual(["skip", "skip"]);
  });

  it("focuses only tests and suites marked only", () => {
    test.only("focused test", async () => {});
    test("unfocused test", async () => {});
    registerDescribe.only("focused suite", () => {
      test("inside focused suite", async () => {});
    });

    const definitions = getRegistry().collectedDefinitions().tests;
    const byName = new Map(definitions.map((definition) => [definition.name, definition.modifier]));
    expect(byName.get("focused test")).not.toBe("skip");
    expect(byName.get("inside focused suite")).not.toBe("skip");
    expect(byName.get("unfocused test")).toBe("skip");
  });

  it("inherits fixme, fail, and slow from a suite", () => {
    registerDescribe.fixme("fixme suite", () => {
      test("fixme child", async () => {});
    });
    registerDescribe.fail("fail suite", () => {
      test("fail child", async () => {});
    });
    registerDescribe.slow("slow suite", () => {
      test("slow child", async () => {});
    });

    const definitions = getRegistry().collectedDefinitions().tests;
    const byName = new Map(definitions.map((definition) => [definition.name, definition.modifier]));
    expect(byName.get("fixme child")).toBe("fixme");
    expect(byName.get("fail child")).toBe("fail");
    expect(byName.get("slow child")).toBe("slow");
  });
});
