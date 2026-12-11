import { afterEach, describe, expect, it } from "vite-plus/test";
import { resetRegistry } from "../packages/test/src/registry";
import { collectSteps, resetStepStack, runStep } from "../packages/test/src/step";
import { normalizeAnnotations, runWithInfo, testInfo } from "../packages/test/src/registry";
import { test as testApi } from "../packages/test/src/index";

afterEach(() => {
  resetStepStack();
  resetRegistry();
});

describe("test.step", () => {
  it("records nested steps in order with durations", async () => {
    await runStep("outer", async () => {
      await runStep("first", async () => {});
      await runStep("second", async () => {});
    });

    const steps = collectSteps();
    expect(steps).toHaveLength(1);
    expect(steps[0].title).toBe("outer");
    expect(steps[0].category).toBe("test.step");
    expect(steps[0].durationMs).toBeGreaterThanOrEqual(0);
    expect(steps[0].steps.map((step) => step.title)).toEqual(["first", "second"]);
  });

  it("records the error and rethrows so the test stays failed", async () => {
    await expect(
      runStep("failing", async () => {
        throw new Error("step boom");
      }),
    ).rejects.toThrow("step boom");

    const steps = collectSteps();
    expect(steps[0].error?.message).toBe("step boom");
  });

  it("returns the body value and starts empty after a reset", async () => {
    await expect(runStep("value", async () => 42)).resolves.toBe(42);
    resetStepStack();
    expect(collectSteps()).toEqual([]);
  });
});

describe("test.info", () => {
  it("throws outside a running test", () => {
    expect(() => testInfo()).toThrow(/only be called while a test is running/);
  });

  it("exposes the current info and restores the previous one", async () => {
    const outer = {
      title: "outer",
      titlePath: ["suite", "outer"],
      retry: 1,
      workerIndex: 2,
      annotations: [] as { type: string; description: string | null }[],
    };

    const seen = await runWithInfo(outer, async () => {
      const info = testInfo();
      info.annotations.push({ type: "issue", description: "BUG-1" });
      return info.title;
    });

    expect(seen).toBe("outer");
    expect(outer.annotations).toHaveLength(1);
    expect(() => testInfo()).toThrow(/only be called while a test is running/);
  });

  it("normalizes one annotation or an array and rejects an empty type", () => {
    expect(normalizeAnnotations(undefined)).toEqual([]);
    expect(normalizeAnnotations({ annotation: { type: "issue" } })).toEqual([
      { type: "issue", description: null },
    ]);
    expect(
      normalizeAnnotations({ annotation: [{ type: "a" }, { type: "b", description: "two" }] }),
    ).toHaveLength(2);
    expect(() => normalizeAnnotations({ annotation: { type: "" } })).toThrow(TypeError);
  });
});

describe("public test API surface", () => {
  it("exposes step and info but no unimplemented modifiers", () => {
    expect(typeof testApi.step).toBe("function");
    expect(typeof testApi.info).toBe("function");
    expect((testApi.step as unknown as Record<string, unknown>).skip).toBeUndefined();
  });
});
