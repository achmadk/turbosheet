/**
 * Worker control loop. The worker imports a real module, keeps its live
 * registrations, executes plans, and writes framed results over a dedicated
 * transport. User output is captured as log frames and attached to results.
 */

import type { FrameTransport } from "./channel.ts";
import { FixtureRuntime } from "./fixtures.ts";
import { CollectionFailure, loadFile, type LoadedFile } from "./loader.ts";
import { captureLogs } from "./logs.ts";
import {
  PROTOCOL_VERSION,
  type ExecutionPlan,
  type Frame,
  type LogEntry,
  type TestResult,
} from "./protocol.ts";
import { executePlan } from "./runner.ts";

export interface WorkerSessionOptions {
  transport: FrameTransport;
  runId: string;
  token: string;
  protocolVersion?: number;
  runtime?: FixtureRuntime;
  load?: (file: string) => Promise<LoadedFile>;
  execute?: typeof executePlan;
}

export class WorkerSession {
  private readonly transport: FrameTransport;
  private readonly runId: string;
  private readonly token: string;
  private readonly protocolVersion: number;
  private readonly runtime: FixtureRuntime;
  private readonly load: (file: string) => Promise<LoadedFile>;
  private readonly execute: typeof executePlan;

  private active: LoadedFile | undefined;
  private moduleLogs: LogEntry[] = [];
  private writes: Promise<void> = Promise.resolve();

  constructor(options: WorkerSessionOptions) {
    this.transport = options.transport;
    this.runId = options.runId;
    this.token = options.token;
    this.protocolVersion = options.protocolVersion ?? PROTOCOL_VERSION;
    this.runtime = options.runtime ?? new FixtureRuntime();
    this.load = options.load ?? loadFile;
    this.execute = options.execute ?? executePlan;
  }

  async run(): Promise<void> {
    await this.send({
      type: "hello",
      protocolVersion: this.protocolVersion,
      runId: this.runId,
      token: this.token,
    });

    for (;;) {
      let frame: Frame;
      try {
        frame = await this.transport.read();
      } catch {
        return;
      }

      switch (frame.type) {
        case "load":
          await this.handleLoad(frame.file);
          break;
        case "run":
          await this.handleRun(frame.plans);
          break;
        case "shutdown":
          await this.handleShutdown(frame.graceMs);
          return;
        case "error":
          break;
        default:
          await this.send({
            type: "error",
            message: `worker received an unexpected '${frame.type}' frame`,
            file: this.active?.file ?? null,
          });
          return;
      }
    }
  }

  private async handleLoad(file: string): Promise<void> {
    this.moduleLogs = [];
    try {
      const loaded = await this.loadWithLogs(file);
      this.active = loaded;
      await this.send({
        type: "loaded",
        file: loaded.file,
        tests: loaded.tests,
        hooks: loaded.hooks,
        suites: loaded.suites,
      });
    } catch (error) {
      this.active = undefined;
      const failure = failureFrom(error, file);
      await this.send({ type: "log", testId: null, source: "stderr", message: failure.message });
      await this.send({ type: "error", message: failure.message, file });
    }
  }

  private async handleRun(plans: ExecutionPlan[]): Promise<void> {
    for (const plan of plans) {
      try {
        await this.ensureLoaded(plan.filePath);
      } catch (error) {
        const failure = failureFrom(error, plan.filePath);
        const result = failedResult(plan, failure.message, this.moduleLogs);
        this.moduleLogs = [];
        await this.send({ type: "result", result });
        continue;
      }

      const entries: LogEntry[] = [];
      const capture = captureLogs((source, message) => {
        entries.push({ source, message });
        void this.send({ type: "log", testId: plan.testId, source, message }).catch(() => {});
      });

      let result: TestResult;
      try {
        result = await this.execute(plan, this.runtime);
      } catch (error) {
        result = failedResult(plan, error instanceof Error ? error.message : String(error), []);
      } finally {
        capture.restore();
      }

      result.logs = [...this.moduleLogs, ...entries];
      this.moduleLogs = [];
      await this.send({ type: "result", result });
    }
  }

  private async handleShutdown(graceMs: number): Promise<void> {
    const entries: LogEntry[] = [];
    const capture = captureLogs((source, message) => {
      entries.push({ source, message });
    });

    let failure: string | undefined;
    try {
      const teardown = this.runtime.teardownWorker();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timedOut = await Promise.race([
        teardown.then(() => false),
        new Promise<boolean>((resolveTimeout) => {
          timer = setTimeout(() => resolveTimeout(true), Math.max(0, graceMs));
        }),
      ]);
      if (timer !== undefined) clearTimeout(timer);
      if (timedOut) {
        failure = `worker fixture teardown exceeded the ${Math.max(0, graceMs)} ms shutdown grace period`;
      }
    } catch (error) {
      failure = `worker fixture teardown failed: ${
        error instanceof Error ? error.message : String(error)
      }`;
    } finally {
      capture.restore();
    }

    for (const entry of entries) {
      await this.send({ type: "log", testId: null, source: entry.source, message: entry.message });
    }
    if (failure) {
      await this.send({ type: "error", message: failure, file: this.active?.file ?? null });
    }
    await this.writes;
    this.transport.close();
  }

  private async ensureLoaded(file: string): Promise<LoadedFile> {
    if (this.active && this.active.file === file) return this.active;
    this.moduleLogs = [];
    try {
      const loaded = await this.loadWithLogs(file);
      this.active = loaded;
      return loaded;
    } catch (error) {
      this.active = undefined;
      throw error;
    }
  }

  private async loadWithLogs(file: string): Promise<LoadedFile> {
    const entries: LogEntry[] = [];
    const capture = captureLogs((source, message) => {
      entries.push({ source, message });
    });

    let loaded: LoadedFile;
    try {
      loaded = await this.load(file);
    } finally {
      capture.restore();
    }

    for (const entry of entries) {
      await this.send({ type: "log", testId: null, source: entry.source, message: entry.message });
    }
    this.moduleLogs = entries;
    return loaded;
  }

  private send(frame: Frame): Promise<void> {
    const next = this.writes.then(() => this.transport.write(frame));
    this.writes = next.catch(() => {});
    return next;
  }
}

function failureFrom(error: unknown, file: string): CollectionFailure {
  if (error instanceof CollectionFailure) return error;
  return new CollectionFailure(
    "import",
    file,
    error instanceof Error ? error.message : String(error),
  );
}

function failedResult(plan: ExecutionPlan, message: string, logs: LogEntry[]): TestResult {
  const error = { message };
  return {
    file: plan.filePath,
    testName: plan.testName,
    suitePath: [...plan.suitePath],
    project: plan.project,
    outcome: "failed",
    error,
    durationMs: 0,
    attempts: [{ status: "failed", durationMs: 0, error }],
    retries: 0,
    logs,
    artifacts: [],
    steps: [],
    annotations: [],
  };
}
