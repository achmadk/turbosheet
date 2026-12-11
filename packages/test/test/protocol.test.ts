import { describe, expect, it } from "vite-plus/test";
import {
  FrameDecoder,
  MAX_FRAME_BYTES,
  PROTOCOL_VERSION,
  decodeFrame,
  encodeFrame,
  type Frame,
} from "../src/protocol.ts";

const hello: Frame = {
  type: "hello",
  protocolVersion: PROTOCOL_VERSION,
  runId: "run-1",
  token: "token-1",
};

const loaded: Frame = {
  type: "loaded",
  file: "/tmp/example.tsheet.ts",
  tests: [
    {
      id: "t1",
      name: "does a thing",
      suitePath: ["outer", "inner"],
      modifier: "slow",
      timeoutMs: 90_000,
    },
  ],
  hooks: [
    {
      id: "h1",
      kind: "beforeEach",
      suitePath: ["outer"],
      timeoutMs: null,
    },
  ],
  suites: [{ path: ["outer"], suiteType: "default" }],
};

const result: Frame = {
  type: "result",
  result: {
    file: "/tmp/example.tsheet.ts",
    testName: "does a thing",
    suitePath: ["outer", "inner"],
    project: null,
    outcome: "failed",
    error: { message: "boom", stack: "at example.ts:1:1" },
    durationMs: 12,
    attempts: [{ status: "failed", durationMs: 12, error: { message: "boom" } }],
    retries: 0,
    logs: [{ source: "console", message: "hello" }],
    artifacts: [{ kind: "screenshot", path: "/tmp/shot.png" }],
    steps: [],
    annotations: [],
  },
};

const run: Frame = {
  type: "run",
  plans: [
    {
      testId: "t1",
      testName: "does a thing",
      suitePath: ["outer", "inner"],
      filePath: "/tmp/example.tsheet.ts",
      project: null,
      modifier: "slow",
      timeoutMs: 90_000,
      retry: 0,
      workerIndex: 0,
      beforeAll: [{ id: "h1", suitePath: ["outer"] }],
      beforeEach: [],
      afterEach: [],
      afterAll: [],
    },
  ],
};

describe("worker protocol", () => {
  it("round-trips every frame variant", () => {
    const frames: Frame[] = [
      hello,
      { type: "load", file: "/tmp/example.tsheet.ts" },
      loaded,
      run,
      result,
      { type: "log", testId: "t1", source: "stdout", message: "hello" },
      { type: "error", message: "cannot load", file: "/tmp/example.tsheet.ts" },
      { type: "shutdown", graceMs: 500 },
    ];

    for (const frame of frames) {
      expect(decodeFrame(encodeFrame(frame))).toEqual(frame);
    }
  });

  it("uses a four-byte big-endian length prefix", () => {
    const bytes = encodeFrame(hello);
    expect(bytes.length).toBeGreaterThan(4);
    expect(bytes.readUInt32BE(0)).toBe(bytes.length - 4);
  });

  it("decodes a payload split across many reads", () => {
    const message = "x".repeat(70_000);
    const bytes = encodeFrame({ type: "log", testId: null, source: "console", message });
    const decoder = new FrameDecoder();

    const frames: Frame[] = [];
    for (let offset = 0; offset < bytes.length; offset += 1_000) {
      frames.push(...decoder.push(bytes.subarray(offset, offset + 1_000)));
    }

    expect(frames).toEqual([{ type: "log", testId: null, source: "console", message }]);
  });

  it("rejects malformed and truncated frames", () => {
    expect(() => decodeFrame(Buffer.from([0, 0, 0]))).toThrow(/truncated/i);
    expect(() => decodeFrame(Buffer.from([0, 0, 0, 4, 0xa1]))).toThrow(/truncated/i);
    expect(() => decodeFrame(Buffer.from([0, 0, 0, 4, 0xa1, 0x64, 0x74, 0x79]))).toThrow(
      /invalid|unexpected/i,
    );
  });

  it("rejects a frame larger than the limit", () => {
    const header = Buffer.alloc(4);
    header.writeUInt32BE(MAX_FRAME_BYTES + 1, 0);
    expect(() => decodeFrame(header)).toThrow(/too large/i);
  });

  it("rejects unknown frame tags", () => {
    const bytes = encodeFrame({ type: "not-a-frame" } as unknown as Frame);
    expect(() => decodeFrame(bytes)).toThrow(/unknown frame/i);
  });
});
