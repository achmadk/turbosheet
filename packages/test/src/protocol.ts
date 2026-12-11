/**
 * Typed worker control frames and the length-prefixed CBOR codec.
 *
 * These types mirror `crates/turbosheet-core/src/protocol.rs`. The serde tag is
 * the frame name and fields are camelCase. Nothing in this module reads user
 * source or reconstructs functions.
 */

import { CborError, decodeCbor, encodeCbor } from "./cbor.ts";

export const PROTOCOL_VERSION = 1;
export const MAX_FRAME_BYTES = 64 * 1024 * 1024;

export type Outcome =
  | "passed"
  | "failed"
  | "timedOut"
  | "skipped"
  | "fixme"
  | "expectedFailure"
  | "flaky"
  | "interrupted";

export type AttemptStatus = "passed" | "failed" | "timedOut" | "interrupted";
export type LogSource = "console" | "stdout" | "stderr";
export type TestModifier = "normal" | "only" | "skip" | "fixme" | "fail" | "slow";
export type HookKind = "beforeAll" | "afterAll" | "beforeEach" | "afterEach";
export type SuiteType = "default" | "serial" | "parallel" | "skip" | "only";

export interface TestError {
  message: string;
  stack?: string | null;
}

export interface Attempt {
  status: AttemptStatus;
  durationMs: number;
  error?: TestError | null;
}

export interface LogEntry {
  source: LogSource;
  message: string;
}

export interface Artifact {
  kind: string;
  path: string;
}

export interface TestStep {
  title: string;
  category: string;
  durationMs: number;
  error?: TestError | null;
  steps: TestStep[];
}

export interface TestAnnotation {
  type: string;
  description?: string | null;
}

export interface TestResult {
  file: string;
  testName: string;
  suitePath: string[];
  project?: string | null;
  outcome: Outcome;
  error?: TestError | null;
  durationMs: number;
  attempts: Attempt[];
  retries: number;
  logs: LogEntry[];
  artifacts: Artifact[];
  steps: TestStep[];
  annotations: TestAnnotation[];
}

export interface TestDefinition {
  id: string;
  name: string;
  suitePath: string[];
  modifier: TestModifier;
  timeoutMs: number | null;
}

export interface HookDefinition {
  id: string;
  kind: HookKind;
  suitePath: string[];
  timeoutMs: number | null;
}

export interface SuiteDefinition {
  path: string[];
  suiteType: SuiteType;
}

export interface PlannedHook {
  id: string;
  suitePath: string[];
}

export interface ExecutionPlan {
  testId: string;
  testName: string;
  suitePath: string[];
  filePath: string;
  project: string | null;
  modifier: TestModifier;
  timeoutMs: number;
  retry: number;
  workerIndex: number;
  beforeAll: PlannedHook[];
  beforeEach: PlannedHook[];
  afterEach: PlannedHook[];
  afterAll: PlannedHook[];
}

export type Frame =
  | { type: "hello"; protocolVersion: number; runId: string; token: string }
  | { type: "load"; file: string }
  | {
      type: "loaded";
      file: string;
      tests: TestDefinition[];
      hooks: HookDefinition[];
      suites: SuiteDefinition[];
    }
  | { type: "run"; plans: ExecutionPlan[] }
  | { type: "result"; result: TestResult }
  | { type: "log"; testId: string | null; source: LogSource; message: string }
  | { type: "error"; message: string; file: string | null }
  | { type: "shutdown"; graceMs: number };

export class ProtocolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProtocolError";
  }
}

export function encodeFrame(frame: Frame): Buffer {
  const payload = encodeCbor(frame);
  if (payload.length > MAX_FRAME_BYTES) {
    throw new ProtocolError(
      `frame is too large: ${payload.length} bytes exceeds the ${MAX_FRAME_BYTES}-byte limit`,
    );
  }

  const bytes = Buffer.allocUnsafe(4 + payload.length);
  bytes.writeUInt32BE(payload.length, 0);
  payload.copy(bytes, 4);
  return bytes;
}

export function decodeFrame(bytes: Uint8Array): Frame {
  if (bytes.length < 4) {
    throw new ProtocolError(
      `frame length prefix is truncated: expected 4 bytes, received ${bytes.length}`,
    );
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const declared = view.getUint32(0, false);
  if (declared > MAX_FRAME_BYTES) {
    throw new ProtocolError(
      `frame is too large: ${declared} bytes exceeds the ${MAX_FRAME_BYTES}-byte limit`,
    );
  }

  const payload = bytes.subarray(4);
  if (payload.length < declared) {
    throw new ProtocolError(
      `frame payload is truncated: expected ${declared} bytes, received ${payload.length}`,
    );
  }
  if (payload.length > declared) {
    throw new ProtocolError(
      `frame payload has ${payload.length - declared} unexpected trailing bytes`,
    );
  }

  let value: unknown;
  try {
    value = decodeCbor(payload);
  } catch (error) {
    if (error instanceof CborError) {
      throw new ProtocolError(`invalid CBOR frame: ${error.message}`);
    }
    throw error;
  }

  return validateFrame(value);
}

function validateFrame(value: unknown): Frame {
  if (!isRecord(value) || typeof value.type !== "string") {
    throw new ProtocolError("frame is not a tagged CBOR map");
  }

  switch (value.type) {
    case "hello":
      return {
        type: "hello",
        protocolVersion: requireNumber(value, "protocolVersion"),
        runId: requireString(value, "runId"),
        token: requireString(value, "token"),
      };
    case "load":
      return { type: "load", file: requireString(value, "file") };
    case "loaded":
      return {
        type: "loaded",
        file: requireString(value, "file"),
        tests: requireArray(value, "tests") as TestDefinition[],
        hooks: requireArray(value, "hooks") as HookDefinition[],
        suites: requireArray(value, "suites") as SuiteDefinition[],
      };
    case "run":
      return { type: "run", plans: requireArray(value, "plans") as ExecutionPlan[] };
    case "result":
      if (!isRecord(value.result)) {
        throw new ProtocolError("result frame is missing its result payload");
      }
      return { type: "result", result: value.result as unknown as TestResult };
    case "log":
      return {
        type: "log",
        testId: optionalString(value, "testId"),
        source: requireString(value, "source") as LogSource,
        message: requireString(value, "message"),
      };
    case "error":
      return {
        type: "error",
        message: requireString(value, "message"),
        file: optionalString(value, "file"),
      };
    case "shutdown":
      return { type: "shutdown", graceMs: requireNumber(value, "graceMs") };
    default:
      throw new ProtocolError(`unknown frame type '${value.type}'`);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireString(value: Record<string, unknown>, key: string): string {
  const item = value[key];
  if (typeof item !== "string") {
    throw new ProtocolError(`frame field '${key}' must be a string`);
  }
  return item;
}

function optionalString(value: Record<string, unknown>, key: string): string | null {
  const item = value[key];
  if (item === undefined || item === null) return null;
  if (typeof item !== "string") {
    throw new ProtocolError(`frame field '${key}' must be a string or null`);
  }
  return item;
}

function requireNumber(value: Record<string, unknown>, key: string): number {
  const item = value[key];
  if (typeof item !== "number" || !Number.isFinite(item)) {
    throw new ProtocolError(`frame field '${key}' must be a finite number`);
  }
  return item;
}

function requireArray(value: Record<string, unknown>, key: string): unknown[] {
  const item = value[key];
  if (!Array.isArray(item)) {
    throw new ProtocolError(`frame field '${key}' must be an array`);
  }
  return item;
}

/**
 * Incremental decoder for a byte stream. It never discards bytes when a frame
 * spans several reads, and it rejects a declared length above the frame cap
 * before allocating the payload.
 */
export class FrameDecoder {
  private buffer: Buffer = Buffer.alloc(0);

  push(chunk: Uint8Array): Frame[] {
    if (chunk.length > 0) {
      this.buffer =
        this.buffer.length === 0 ? Buffer.from(chunk) : Buffer.concat([this.buffer, chunk]);
    }

    const frames: Frame[] = [];
    while (this.buffer.length >= 4) {
      const declared = this.buffer.readUInt32BE(0);
      if (declared > MAX_FRAME_BYTES) {
        throw new ProtocolError(
          `frame is too large: ${declared} bytes exceeds the ${MAX_FRAME_BYTES}-byte limit`,
        );
      }
      if (this.buffer.length < 4 + declared) {
        break;
      }

      frames.push(decodeFrame(this.buffer.subarray(0, 4 + declared)));
      this.buffer = this.buffer.subarray(4 + declared);
    }
    return frames;
  }
}
