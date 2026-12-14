/**
 * Fixture lifecycle: test-scoped and worker-scoped values with reverse-order
 * teardown. Browser fixtures are lazy, so a test that never touches `page`
 * never launches a browser.
 */

import {
  createBrowser,
  contextOptionsFromUse,
  useOptions,
  withBaseUrl,
  type BrowserLike,
} from "./browser.ts";
import type { FixtureDefinition, FixtureDefinitions, FixtureFunction } from "./registry.ts";
import type { TestError } from "./protocol.ts";

export type FixtureScope = "test" | "worker";

export interface TestFixtures {
  values: Record<string, unknown>;
  workerValues: Record<string, unknown>;
  teardown: () => Promise<Error[]>;
}

interface FixtureEntry {
  function: FixtureFunction;
  scope: FixtureScope;
}

const BUILTIN_NAMES = new Set(["browser", "context", "page"]);

export const builtinFixtures: FixtureDefinitions = {
  browser: [
    async (_fixtures, use) => {
      const browser = await createBrowser();
      await use(browser);
      await (browser as BrowserLike).close();
    },
    { scope: "worker" },
  ],
  context: [
    async ({ browser }, use) => {
      const context = await (browser as BrowserLike).newContext(
        contextOptionsFromUse(useOptions()),
      );
      await use(context);
      await (context as { close: () => Promise<void> }).close();
    },
    { scope: "test" },
  ],
  page: [
    async ({ context }, use) => {
      const page = await (context as { newPage: () => Promise<unknown> }).newPage();
      await use(withBaseUrl(page as Record<string, unknown>, useOptions().baseURL) as unknown);
      await (page as { close?: () => Promise<void> }).close?.();
    },
    { scope: "test" },
  ],
};

export class FixtureRuntime {
  private readonly workerCache = new Map<string, unknown>();
  private readonly workerTeardowns: Array<() => Promise<void>> = [];
  private readonly workerDefinitions = new Map<string, FixtureEntry>();
  private readonly suiteFailures = new Map<string, TestError>();
  private readonly afterAllRan = new Set<string>();
  private readonly resolvingWorker = new Set<string>();

  async ensureWorkerFixtures(definitions: FixtureDefinitions): Promise<Record<string, unknown>> {
    const merged = { ...builtinFixtures, ...definitions };
    for (const [name, definition] of Object.entries(merged)) {
      const entry = fixtureEntry(name, definition);
      if (entry.scope !== "worker" || BUILTIN_NAMES.has(name)) continue;

      const previous = this.workerDefinitions.get(name);
      if (previous && previous.function !== entry.function && this.workerCache.has(name)) {
        throw new Error(`worker fixture "${name}" was redefined after it was set up`);
      }
      this.workerDefinitions.set(name, entry);
      await this.resolveWorkerFixture(name, merged);
    }

    return this.workerValues(merged);
  }

  async createTest(definitions: FixtureDefinitions): Promise<TestFixtures> {
    const merged = { ...builtinFixtures, ...definitions };
    const workerValues = await this.ensureWorkerFixtures(definitions);
    const testCache = new Map<string, unknown>();
    const testTeardowns: Array<() => Promise<void>> = [];
    const resolving = new Set<string>();
    const testValues: Record<string, unknown> = {};

    const context: ResolutionContext = {
      definitions: merged,
      workerValues,
      testValues,
      testCache,
      testTeardowns,
      resolving,
      workerRuntime: this,
    };

    try {
      for (const [name, definition] of Object.entries(merged)) {
        const entry = fixtureEntry(name, definition);
        if (entry.scope !== "test" || BUILTIN_NAMES.has(name)) continue;
        await resolveTestFixture(name, context);
      }
    } catch (error) {
      await teardownAll(testTeardowns);
      throw error;
    }

    const values = this.buildValues(context);
    let tornDown = false;
    return {
      values,
      workerValues,
      teardown: async () => {
        if (tornDown) return [];
        tornDown = true;
        return teardownAll(testTeardowns);
      },
    };
  }

  async teardownWorker(): Promise<Error[]> {
    return teardownAll(this.workerTeardowns);
  }

  markSuiteFailure(path: string[], error: TestError): void {
    this.suiteFailures.set(suiteKey(path), error);
  }

  suiteFailure(path: string[]): TestError | undefined {
    for (let depth = path.length; depth >= 0; depth -= 1) {
      const failure = this.suiteFailures.get(suiteKey(path.slice(0, depth)));
      if (failure) return failure;
    }
    return undefined;
  }

  takeAfterAll(path: string[]): boolean {
    const key = suiteKey(path);
    if (this.afterAllRan.has(key)) return false;
    this.afterAllRan.add(key);
    return true;
  }

  async resolveWorkerFixture(name: string, definitions: FixtureDefinitions): Promise<unknown> {
    if (this.workerCache.has(name)) return this.workerCache.get(name);
    if (this.resolvingWorker.has(name)) {
      throw new Error(`circular worker fixture dependency involving "${name}"`);
    }

    const definition = definitions[name];
    if (!definition) throw new Error(`unknown worker fixture "${name}"`);
    const entry = fixtureEntry(name, definition);
    if (entry.scope !== "worker") {
      throw new Error(`fixture "${name}" is test-scoped and cannot be used by a worker fixture`);
    }

    this.resolvingWorker.add(name);
    try {
      const bag = this.workerValues(definitions);
      const { value, teardown } = await runFixture(name, entry.function, bag);
      this.workerCache.set(name, value);
      this.workerTeardowns.push(teardown);
      return value;
    } finally {
      this.resolvingWorker.delete(name);
    }
  }

  private workerValues(definitions: FixtureDefinitions): Record<string, unknown> {
    const values: Record<string, unknown> = {};
    for (const [name, value] of this.workerCache) {
      values[name] = value;
    }

    const browserDefinition = definitions.browser;
    const browserEntry = browserDefinition ? fixtureEntry("browser", browserDefinition) : undefined;
    if (browserEntry?.scope === "worker") {
      values.browser = lazyFixture(() => this.resolveWorkerFixture("browser", definitions));
    }
    return values;
  }

  buildValues(context: ResolutionContext): Record<string, unknown> {
    const values: Record<string, unknown> = { ...context.workerValues };
    for (const [name, value] of Object.entries(context.testValues)) {
      values[name] = value;
    }

    for (const name of BUILTIN_NAMES) {
      const definition = context.definitions[name];
      if (!definition) continue;
      const entry = fixtureEntry(name, definition);
      if (entry.scope === "test") {
        values[name] = lazyFixture(() => resolveTestFixture(name, context));
      }
    }

    return values;
  }
}

interface ResolutionContext {
  definitions: FixtureDefinitions;
  workerValues: Record<string, unknown>;
  testValues: Record<string, unknown>;
  testCache: Map<string, unknown>;
  testTeardowns: Array<() => Promise<void>>;
  resolving: Set<string>;
  workerRuntime: FixtureRuntime;
}

async function resolveTestFixture(name: string, context: ResolutionContext): Promise<unknown> {
  if (context.testCache.has(name)) return context.testCache.get(name);

  const definition = context.definitions[name];
  if (!definition) throw new Error(`unknown fixture "${name}"`);
  const entry = fixtureEntry(name, definition);

  if (entry.scope === "worker") {
    return context.workerRuntime.resolveWorkerFixture(name, context.definitions);
  }
  if (context.resolving.has(name)) {
    throw new Error(`circular test fixture dependency involving "${name}"`);
  }

  context.resolving.add(name);
  try {
    const runtime = context.workerRuntime;
    const values = runtime.buildValues(context);
    const { value, teardown } = await runFixture(name, entry.function, values);
    context.testCache.set(name, value);
    context.testValues[name] = value;
    context.testTeardowns.push(teardown);
    return value;
  } finally {
    context.resolving.delete(name);
  }
}

function fixtureEntry(name: string, definition: FixtureDefinition): FixtureEntry {
  if (Array.isArray(definition)) {
    return { function: definition[0], scope: definition[1].scope ?? "test" };
  }
  const scope = (definition as FixtureFunction & { scope?: FixtureScope }).scope;
  return { function: definition, scope: scope ?? (name === "browser" ? "worker" : "test") };
}

function lazyFixture(resolve: () => Promise<unknown>): unknown {
  let pending: Promise<unknown> | undefined;
  const get = () => (pending ??= resolve());

  return new Proxy(function () {}, {
    get(_target, property) {
      if (property === "then" || property === Symbol.toStringTag) return undefined;
      return memberProxy(property);
    },
  });

  function memberProxy(property: PropertyKey): unknown {
    return new Proxy(function () {}, {
      get(_target, inner) {
        if (inner === "then" || inner === Symbol.toStringTag) return undefined;
        return (...args: unknown[]) => callMember(property, inner, args);
      },
      apply(_target, _thisArg, args: unknown[]) {
        return callMember(property, undefined, args);
      },
    });
  }

  function callMember(
    property: PropertyKey,
    inner: PropertyKey | undefined,
    args: unknown[],
  ): unknown {
    return chain(
      get().then((value) => {
        const owner = (value as Record<PropertyKey, unknown>)[property];
        const member =
          inner === undefined
            ? owner
            : (owner as Record<PropertyKey, unknown> | undefined)?.[inner];
        if (typeof member === "function") {
          return (member as (...innerArgs: unknown[]) => unknown).apply(
            inner === undefined ? value : owner,
            args,
          );
        }
        return member;
      }),
    );
  }
}

/** A thenable that also forwards chained member calls (Playwright style). */
function chain(pending: Promise<unknown>): unknown {
  return new Proxy(function () {}, {
    get(_target, property) {
      if (property === "then") return pending.then.bind(pending);
      if (property === "catch") return pending.catch.bind(pending);
      if (property === "finally") return pending.finally.bind(pending);
      if (property === Symbol.toStringTag) return "Promise";
      return (...args: unknown[]) =>
        chain(
          pending.then((value) => {
            const member = (value as Record<PropertyKey, unknown>)[property];
            return typeof member === "function"
              ? (member as (...innerArgs: unknown[]) => unknown).apply(value, args)
              : member;
          }),
        );
    },
    apply(_target, _thisArg, args: unknown[]) {
      return chain(
        pending.then((value) =>
          typeof value === "function" ? (value as (...a: unknown[]) => unknown)(...args) : value,
        ),
      );
    },
  });
}

async function runFixture(
  name: string,
  fixture: FixtureFunction,
  bag: Record<string, unknown>,
): Promise<{ value: unknown; teardown: () => Promise<void> }> {
  let used = false;
  let useValue: unknown;
  let resolveUse: (() => void) | undefined;
  let rejectUse: ((error: unknown) => void) | undefined;
  let release: (() => void) | undefined;

  const useCalled = new Promise<void>((resolve, reject) => {
    resolveUse = resolve;
    rejectUse = reject;
  });
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });

  const running = (async () => {
    try {
      await fixture(bag, async (value) => {
        if (used) throw new Error(`fixture "${name}" called use() more than once`);
        used = true;
        useValue = value;
        resolveUse?.();
        await released;
      });
      if (!used) {
        rejectUse?.(new Error(`fixture "${name}" did not call use()`));
      }
    } catch (error) {
      rejectUse?.(error);
      throw error;
    }
  })();
  void running.catch(() => {});

  await useCalled;
  return {
    value: useValue,
    teardown: async () => {
      release?.();
      await running;
    },
  };
}

async function teardownAll(stack: Array<() => Promise<void>>): Promise<Error[]> {
  const errors: Error[] = [];
  while (stack.length > 0) {
    const teardown = stack.pop();
    if (!teardown) continue;
    try {
      await teardown();
    } catch (error) {
      errors.push(error instanceof Error ? error : new Error(String(error)));
    }
  }
  return errors;
}

function suiteKey(path: string[]): string {
  return path.join("\u0000");
}

export function fixtureError(error: unknown): TestError {
  if (error instanceof Error) {
    return { message: error.message, stack: error.stack };
  }
  return { message: String(error) };
}
