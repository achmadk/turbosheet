/**
 * Execute one execution plan against the live registrations in this worker.
 *
 * The runner owns hook ordering, fixture teardown, expected-failure
 * classification, and timeout reporting. It returns a complete `TestResult`
 * with a single attempt; retries and flaky classification stay in the Rust
 * scheduler.
 */

import { FixtureRuntime, fixtureError, type TestFixtures } from "./fixtures.ts";
import type {
  Attempt,
  AttemptStatus,
  ExecutionPlan,
  LogSource,
  Outcome,
  TestError,
  TestResult,
} from "./protocol.ts";
import { findHook, findTest, runWithInfo, type RegisteredTest, type TestInfo } from "./registry.ts";
import { collectSteps, resetStepStack } from "./step.ts";

export type LogSink = (source: LogSource, message: string) => void;

export interface ExecuteOptions {
  onLog?: LogSink;
}

export async function executePlan(
  plan: ExecutionPlan,
  runtime: FixtureRuntime,
  options: ExecuteOptions = {},
): Promise<TestResult> {
  resetStepStack();
  const test = findTest(plan.testId);
  const annotations = test ? [...test.annotations] : [];
  const info: TestInfo = {
    title: plan.testName,
    titlePath: [...plan.suitePath, plan.testName],
    retry: plan.retry,
    workerIndex: plan.workerIndex,
    annotations,
  };

  try {
    const result = await runWithInfo(info, () => executePlanInner(plan, runtime, options));
    return { ...result, steps: collectSteps(), annotations: [...annotations] };
  } finally {
    resetStepStack();
  }
}

async function executePlanInner(
  plan: ExecutionPlan,
  runtime: FixtureRuntime,
  options: ExecuteOptions = {},
): Promise<TestResult> {
  const startedAt = Date.now();
  const onLog = options.onLog ?? (() => {});
  const test = findTest(plan.testId);
  const base = resultFor(plan, startedAt);

  if (!test) {
    return failed(base, {
      message: `test '${plan.testId}' is not registered in this worker`,
    });
  }

  if (plan.modifier === "skip" || plan.modifier === "fixme") {
    return {
      ...base,
      outcome: plan.modifier === "skip" ? "skipped" : "fixme",
      durationMs: Date.now() - startedAt,
    };
  }

  const knownFailure = runtime.suiteFailure(plan.suitePath);
  if (knownFailure) {
    const afterAllError = await runAfterAll(plan, runtime, {}, onLog);
    return {
      ...(afterAllError ? failed(base, afterAllError.error) : base),
      outcome: "skipped",
      error: knownFailure,
      durationMs: Date.now() - startedAt,
    };
  }

  let workerValues: Record<string, unknown>;
  try {
    workerValues = await runtime.ensureWorkerFixtures(test.fixtures);
  } catch (error) {
    return failed(base, fixtureError(error));
  }

  const beforeAllFailure = await runHooks(
    plan.beforeAll,
    runtime,
    workerValues,
    plan,
    onLog,
    "beforeAll",
  );
  if (beforeAllFailure) {
    runtime.markSuiteFailure(beforeAllFailure.suitePath, beforeAllFailure.error);
    const afterAllFailure = await runAfterAll(plan, runtime, workerValues, onLog);
    return {
      ...base,
      outcome: "skipped",
      error: beforeAllFailure.error,
      durationMs: Date.now() - startedAt,
      ...(afterAllFailure ? { outcome: "failed" as const, error: afterAllFailure.error } : {}),
    };
  }

  let fixtures: TestFixtures;
  try {
    fixtures = await runtime.createTest(test.fixtures);
  } catch (error) {
    return failed(base, fixtureError(error));
  }

  const beforeEachFailure = await runHooks(
    plan.beforeEach,
    runtime,
    fixtures.values,
    plan,
    onLog,
    "beforeEach",
  );

  let body: BodyOutcome | undefined;
  if (!beforeEachFailure) {
    body = await runWithTimeout("test body", plan.timeoutMs, () => test.function(fixtures.values));
  }

  const afterEachFailure = await runHooks(
    plan.afterEach,
    runtime,
    fixtures.values,
    plan,
    onLog,
    "afterEach",
  );
  const afterAllFailure = await runAfterAll(plan, runtime, workerValues, onLog);
  const teardownErrors = await fixtures.teardown();

  const firstFailure =
    beforeEachFailure?.error ??
    afterEachFailure?.error ??
    afterAllFailure?.error ??
    (teardownErrors[0] ? fixtureError(teardownErrors[0]) : undefined);

  if (firstFailure) {
    return {
      ...base,
      outcome: "failed",
      error: firstFailure,
      attempts: [attemptFor("failed", body?.durationMs ?? 0, firstFailure)],
      durationMs: Date.now() - startedAt,
    };
  }

  if (!body) {
    return failed(base, { message: "test body was not executed" });
  }

  const classified = classifyBody(test, plan, body, base);
  return {
    ...classified,
    durationMs: Date.now() - startedAt,
  };
}

interface BodyOutcome {
  status: AttemptStatus;
  durationMs: number;
  error?: TestError;
}

interface HookFailure {
  error: TestError;
  suitePath: string[];
}

async function runHooks(
  hooks: ExecutionPlan["beforeAll"],
  runtime: FixtureRuntime,
  values: Record<string, unknown>,
  plan: ExecutionPlan,
  onLog: LogSink,
  kind: "beforeAll" | "beforeEach" | "afterEach" | "afterAll",
): Promise<HookFailure | undefined> {
  let firstFailure: HookFailure | undefined;

  for (const planned of hooks) {
    const hook = findHook(planned.id);
    if (!hook) {
      const failure: HookFailure = {
        error: { message: `hook '${planned.id}' is not registered in this worker` },
        suitePath: planned.suitePath,
      };
      if (!firstFailure) firstFailure = failure;
      if (kind === "beforeAll" || kind === "beforeEach") return firstFailure;
      continue;
    }

    const timeoutMs = hook.definition.timeoutMs ?? plan.timeoutMs;
    const outcome = await runWithTimeout(`${kind} hook '${planned.id}'`, timeoutMs, () =>
      hook.function(values),
    );
    if (outcome.status !== "passed") {
      const failure: HookFailure = {
        error: outcome.error ?? { message: `${kind} hook '${planned.id}' failed` },
        suitePath: planned.suitePath,
      };
      if (!firstFailure) firstFailure = failure;
      if (kind === "beforeAll" || kind === "beforeEach") return firstFailure;
    }
  }

  runtime;
  onLog;
  return firstFailure;
}

async function runAfterAll(
  plan: ExecutionPlan,
  runtime: FixtureRuntime,
  values: Record<string, unknown>,
  onLog: LogSink,
): Promise<HookFailure | undefined> {
  let firstFailure: HookFailure | undefined;

  for (const planned of plan.afterAll) {
    if (!runtime.takeAfterAll(planned.suitePath)) continue;
    const failure = await runHooks([planned], runtime, values, plan, onLog, "afterAll");
    if (failure && !firstFailure) firstFailure = failure;
  }

  return firstFailure;
}

async function runWithTimeout(
  name: string,
  timeoutMs: number,
  body: () => unknown | Promise<unknown>,
): Promise<BodyOutcome> {
  const startedAt = Date.now();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeout = new Promise<BodyOutcome>((resolve) => {
    timer = setTimeout(
      () => {
        timedOut = true;
        resolve({
          status: "timedOut",
          durationMs: Date.now() - startedAt,
          error: {
            message: `${name} timed out after ${timeoutMs}ms; last observed state: waiting for ${name}`,
          },
        });
      },
      Math.max(1, timeoutMs),
    );
  });

  const run = Promise.resolve()
    .then(body)
    .then<BodyOutcome, BodyOutcome>(
      () => ({ status: "passed", durationMs: Date.now() - startedAt }),
      (error: unknown) => ({
        status: "failed",
        durationMs: Date.now() - startedAt,
        error: normalizeError(error, name),
      }),
    );
  void run.catch(() => {});

  try {
    const outcome = await Promise.race([run, timeout]);
    if (timedOut) {
      return outcome;
    }
    return outcome;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function classifyBody(
  test: RegisteredTest,
  plan: ExecutionPlan,
  body: BodyOutcome,
  base: TestResult,
): TestResult {
  const attempt = attemptFor(body.status, body.durationMs, body.error);
  const attempts: Attempt[] = [attempt];

  if (plan.modifier === "fail") {
    if (body.status === "passed") {
      return {
        ...base,
        outcome: "failed",
        error: { message: "test was expected to fail but passed" },
        attempts,
      };
    }
    return {
      ...base,
      outcome: "expectedFailure",
      error: body.error,
      attempts,
    };
  }

  const outcome: Outcome =
    body.status === "passed" ? "passed" : body.status === "timedOut" ? "timedOut" : "failed";

  test;
  return {
    ...base,
    outcome,
    error: body.error,
    attempts,
  };
}

function attemptFor(
  status: AttemptStatus,
  durationMs: number,
  error: TestError | undefined,
): Attempt {
  return {
    status,
    durationMs,
    ...(error ? { error } : {}),
  };
}

function failed(base: TestResult, error: TestError): TestResult {
  return {
    ...base,
    outcome: "failed",
    error,
    attempts: [attemptFor("failed", 0, error)],
  };
}

function resultFor(plan: ExecutionPlan, startedAt: number): TestResult {
  return {
    file: plan.filePath,
    testName: plan.testName,
    suitePath: [...plan.suitePath],
    project: plan.project,
    outcome: "failed",
    error: null,
    durationMs: Date.now() - startedAt,
    attempts: [],
    retries: 0,
    logs: [],
    artifacts: [],
    steps: [],
    annotations: [],
  };
}

function normalizeError(error: unknown, context: string): TestError {
  const normalized = fixtureError(error);
  if (
    /target closed|browser (?:has been )?closed|session closed|browser has disconnected|page crashed/i.test(
      normalized.message,
    )
  ) {
    return {
      ...normalized,
      message: `browser crashed during ${context}: ${normalized.message}`,
    };
  }
  return normalized;
}
