import { describe, expect, it } from "vite-plus/test";
import {
  decodeFrame,
  encodeFrame,
  type ExecutionPlan,
  type TestResult,
} from "../packages/test/src/protocol";

function roundTrip<T>(frame: unknown): T {
  return decodeFrame(encodeFrame(frame as never)) as T;
}

describe("worker protocol", () => {
  it("decodes a result carrying steps and annotations", () => {
    const result: TestResult = {
      file: "meta/fixtures/features/steps.tsheet.ts",
      testName: "nested steps",
      suitePath: ["features"],
      outcome: "passed",
      durationMs: 12,
      attempts: [{ status: "passed", durationMs: 12 }],
      retries: 0,
      logs: [],
      artifacts: [],
      steps: [
        {
          title: "outer",
          category: "test.step",
          durationMs: 10,
          steps: [{ title: "inner", category: "test.step", durationMs: 4, steps: [] }],
        },
      ],
      annotations: [{ type: "issue", description: "TS-1" }],
    };

    const frame = roundTrip<{ type: "result"; result: TestResult }>({
      type: "result",
      result,
    });

    expect(frame.result.steps[0].steps[0].title).toBe("inner");
    expect(frame.result.annotations[0].type).toBe("issue");
  });

  it("decodes a result that omits steps and annotations", () => {
    const frame = roundTrip<{ type: "result"; result: Record<string, unknown> }>({
      type: "result",
      result: {
        file: "a.tsheet.ts",
        testName: "t",
        suitePath: [],
        outcome: "passed",
        durationMs: 1,
        attempts: [],
        retries: 0,
        logs: [],
        artifacts: [],
      },
    });

    expect(frame.result.steps).toBeUndefined();
    expect(frame.result.annotations).toBeUndefined();
  });

  it("decodes a plan carrying retry and worker index", () => {
    const plan: ExecutionPlan = {
      testId: "t1",
      testName: "t",
      suitePath: [],
      filePath: "a.tsheet.ts",
      project: null,
      modifier: "normal",
      timeoutMs: 5000,
      retry: 2,
      workerIndex: 3,
      beforeAll: [],
      beforeEach: [],
      afterEach: [],
      afterAll: [],
    };

    const frame = roundTrip<{ type: "run"; plans: ExecutionPlan[] }>({
      type: "run",
      plans: [plan],
    });

    expect(frame.plans[0].retry).toBe(2);
    expect(frame.plans[0].workerIndex).toBe(3);
  });
});
