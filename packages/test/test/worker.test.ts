import { afterEach, describe, expect, it } from "vite-plus/test";
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { SocketFrameChannel } from "../src/channel.ts";
import type { ExecutionPlan, Frame, HookKind, PlannedHook } from "../src/protocol.ts";

const workerEntry = resolve("packages/test/src/main.ts");
const workerFixtures = resolve("packages/test/fixtures/worker");

interface Harness {
  channel: SocketFrameChannel;
  child: ChildProcess;
  server: Server;
  sockets: Socket[];
  hello: Extract<Frame, { type: "hello" }>;
  childExit: Promise<void>;
  close: () => Promise<void>;
}

const harnesses: Harness[] = [];

afterEach(async () => {
  while (harnesses.length > 0) {
    const harness = harnesses.pop();
    if (harness) await harness.close();
  }
});

describe("worker control channel", () => {
  it("announces itself and runs a real module without sharing the data channel", async () => {
    const worker = await startWorker();
    expect(worker.hello.protocolVersion).toBe(1);

    await worker.channel.write({ type: "load", file: join(workerFixtures, "logs.tsheet.ts") });
    const { frame: loadedFrame, seen: loadFrames } = await readUntil(
      worker.channel,
      (frame) => frame.type === "loaded",
      "loaded frame",
    );
    if (loadedFrame.type !== "loaded") throw new Error("expected a loaded frame");

    const moduleLogs = logFrames(loadFrames);
    expect(moduleLogs).toContainEqual({
      type: "log",
      testId: null,
      source: "console",
      message: "module loaded",
    });

    const plan = planFor(loadedFrame, "logs and passes");
    await worker.channel.write({ type: "run", plans: [plan] });
    const { frame: resultFrame, seen: runFrames } = await readUntil(
      worker.channel,
      (frame) => frame.type === "result",
      "result frame",
    );
    if (resultFrame.type !== "result") throw new Error("expected a result frame");

    expect(resultFrame.result.outcome).toBe("passed");
    expect(resultFrame.result.logs).toEqual([
      { source: "console", message: "module loaded" },
      { source: "console", message: "hello from fixture" },
      { source: "stderr", message: "stderr from fixture" },
    ]);
    expect(logFrames(runFrames).map((frame) => frame.message)).toContain("hello from fixture");
    expect(logFrames(runFrames).map((frame) => frame.message)).toContain("stderr from fixture");
  });

  it("preserves nested hook order and runs afterAll once", async () => {
    const worker = await startWorker();
    const loaded = await load(worker, join(workerFixtures, "hooks.tsheet.ts"));
    const plan = planFor(loaded, "observes hook order");

    await worker.channel.write({ type: "run", plans: [plan] });
    const { frame } = await readUntil(
      worker.channel,
      (candidate) => candidate.type === "result",
      "result frame",
    );
    if (frame.type !== "result") throw new Error("expected a result frame");

    expect(frame.result.outcome).toBe("passed");
    expect(frame.result.logs.map((entry) => entry.message)).toEqual([
      "parent beforeAll,child beforeAll,parent beforeEach,child beforeEach,test",
      "final:parent beforeAll,child beforeAll,parent beforeEach,child beforeEach,test,child afterEach,parent afterEach,child afterAll,parent afterAll",
    ]);
  });

  it("tears down worker-scoped fixtures on shutdown", async () => {
    const worker = await startWorker();
    const loaded = await load(worker, join(workerFixtures, "fixtures.tsheet.ts"));
    const plan = planFor(loaded, "uses fixtures");

    await worker.channel.write({ type: "run", plans: [plan] });
    const { frame } = await readUntil(
      worker.channel,
      (candidate) => candidate.type === "result",
      "result frame",
    );
    if (frame.type !== "result") throw new Error("expected a result frame");

    expect(frame.result.outcome).toBe("passed");
    expect(frame.result.logs.map((entry) => entry.message)).toEqual([
      "worker setup,setup,body value",
    ]);

    await worker.channel.write({ type: "shutdown", graceMs: 2_000 });
    const shutdownLogs: string[] = [];
    for (;;) {
      try {
        const next = await withTimeout(worker.channel.read(), 5_000, "worker shutdown");
        if (next.type === "log") shutdownLogs.push(next.message);
      } catch (error) {
        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).toContain("control channel closed");
        break;
      }
    }

    expect(shutdownLogs).toContain("worker teardown");
    await worker.childExit;
  });

  it("reports a collection failure and stays usable", async () => {
    const worker = await startWorker();
    const directory = await mkdtemp(join(tmpdir(), "turbosheet-worker-"));
    try {
      const broken = join(directory, "component.tsx");
      await writeFile(
        broken,
        `import { test } from "@turbosheet/test";\nconst element = <div />;\ntest("jsx", () => {});\n`,
        "utf8",
      );

      await worker.channel.write({ type: "load", file: broken });
      const { frame } = await readUntil(
        worker.channel,
        (candidate) => candidate.type === "error",
        "error frame",
      );
      if (frame.type !== "error") throw new Error("expected an error frame");
      expect(frame.message).toContain("Unsupported syntax");
      expect(frame.file).toBe(broken);

      const loaded = await load(worker, join(workerFixtures, "logs.tsheet.ts"));
      const plan = planFor(loaded, "logs and passes");
      await worker.channel.write({ type: "run", plans: [plan] });
      const { frame: result } = await readUntil(
        worker.channel,
        (candidate) => candidate.type === "result",
        "result frame",
      );
      if (result.type !== "result") throw new Error("expected a result frame");
      expect(result.result.outcome).toBe("passed");
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});

async function startWorker(): Promise<Harness> {
  const token = `token-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const runId = `run-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const sockets: Socket[] = [];
  const server = createServer((socket) => sockets.push(socket));

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") {
    server.close();
    throw new Error("control server did not bind a TCP port");
  }

  const child = spawn(process.execPath, [workerEntry], {
    cwd: resolve("."),
    env: {
      ...process.env,
      TURBOSHEET_CONTROL_HOST: "127.0.0.1",
      TURBOSHEET_CONTROL_PORT: String(address.port),
      TURBOSHEET_TOKEN: token,
      TURBOSHEET_RUN_ID: runId,
      TURBOSHEET_PROTOCOL_VERSION: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let stderr = "";
  child.stderr?.on("data", (chunk: Buffer) => {
    stderr += chunk.toString();
  });

  let childExit: Promise<void> = Promise.resolve();
  const terminated = new Promise<never>((_, reject) => {
    child.once("exit", (code, signal) => {
      reject(
        new Error(`worker exited before connecting (code=${code}, signal=${signal}): ${stderr}`),
      );
    });
  });

  const socket = await withTimeout(
    Promise.race([
      new Promise<Socket>((resolveSocket) => {
        const connected = sockets[0];
        if (connected) resolveSocket(connected);
        else server.once("connection", resolveSocket);
      }),
      terminated,
    ]),
    10_000,
    "worker connection",
  );

  const channel = new SocketFrameChannel(socket);
  const { frame: hello } = await readUntil(
    channel,
    (frame) => frame.type === "hello",
    "hello frame",
  );
  if (hello.type !== "hello") throw new Error("expected a hello frame");
  expect(hello.runId).toBe(runId);
  expect(hello.token).toBe(token);

  childExit = new Promise<void>((resolveExit) => {
    if (child.exitCode !== null || child.signalCode !== null) {
      resolveExit();
      return;
    }
    child.once("exit", () => resolveExit());
  });

  const harness: Harness = {
    channel,
    child,
    server,
    sockets,
    hello,
    childExit,
    close: async () => {
      channel.destroy();
      for (const active of sockets) active.destroy();
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGKILL");
        await childExit;
      }
      await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
    },
  };
  harnesses.push(harness);
  return harness;
}

async function load(worker: Harness, file: string): Promise<Extract<Frame, { type: "loaded" }>> {
  await worker.channel.write({ type: "load", file });
  const { frame } = await readUntil(
    worker.channel,
    (candidate) => candidate.type === "loaded",
    "loaded frame",
  );
  if (frame.type !== "loaded") throw new Error("expected a loaded frame");
  return frame;
}

async function readUntil(
  channel: SocketFrameChannel,
  predicate: (frame: Frame) => boolean,
  what: string,
  timeoutMs = 10_000,
): Promise<{ frame: Frame; seen: Frame[] }> {
  const seen: Frame[] = [];
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      throw new Error(
        `timed out waiting for ${what}; saw ${seen.map((frame) => frame.type).join(",")}`,
      );
    }
    const frame = await withTimeout(channel.read(), remaining, what);
    if (predicate(frame)) return { frame, seen };
    seen.push(frame);
  }
}

function logFrames(frames: Frame[]): Array<Extract<Frame, { type: "log" }>> {
  return frames.filter((frame): frame is Extract<Frame, { type: "log" }> => frame.type === "log");
}

function planFor(
  loaded: Extract<Frame, { type: "loaded" }>,
  name: string,
  options: { timeoutMs?: number } = {},
): ExecutionPlan {
  const definition = loaded.tests.find((test) => test.name === name);
  if (!definition) throw new Error(`unknown test ${name}`);

  return {
    testId: definition.id,
    testName: definition.name,
    suitePath: definition.suitePath,
    filePath: loaded.file,
    project: null,
    modifier: definition.modifier,
    timeoutMs: options.timeoutMs ?? 5_000,
    retry: 0,
    workerIndex: 0,
    beforeAll: orderedHooks(loaded.hooks, "beforeAll", definition.suitePath),
    beforeEach: orderedHooks(loaded.hooks, "beforeEach", definition.suitePath),
    afterEach: orderedHooks(loaded.hooks, "afterEach", definition.suitePath),
    afterAll: orderedHooks(loaded.hooks, "afterAll", definition.suitePath),
  };
}

function orderedHooks(
  hooks: Extract<Frame, { type: "loaded" }>["hooks"],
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

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, what: string): Promise<T> {
  return new Promise<T>((resolvePromise, rejectPromise) => {
    const timer = setTimeout(() => {
      rejectPromise(new Error(`timed out waiting for ${what} after ${timeoutMs}ms`));
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolvePromise(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        rejectPromise(error);
      },
    );
  });
}
