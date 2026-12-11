/**
 * Public worker-side test API: `test`, `describe`, and hooks.
 *
 * These functions register the original live functions. They never serialize
 * a function or evaluate source text.
 */

import type { HookKind, SuiteType, TestModifier } from "./protocol.ts";
import {
  beginSuite,
  endSuite,
  normalizeAnnotations,
  registerHook,
  registerTest,
  testInfo,
  type FixtureDefinitions,
  type HookBody,
  type TestAnnotation,
  type TestBody,
  type TestInfo,
  type TestOptions,
} from "./registry.ts";
import { runStep } from "./step.ts";

export type { FixtureDefinition, FixtureDefinitions, FixtureOptions } from "./registry.ts";
export type { TestAnnotation, TestInfo, TestOptions } from "./registry.ts";
export { getRegistry, resetRegistry } from "./registry.ts";
export {
  expect,
  resetEngineExpect,
  setEngineExpect,
  type EngineExpectation,
  type MatcherOptions,
  type ValueExpectation,
} from "./expect/index.ts";

export interface TestApi {
  (name: string, body: TestBody): void;
  (name: string, options: TestOptions, body: TestBody): void;
  only: TestApi;
  skip: TestApi;
  fixme: TestApi;
  fail: TestApi;
  slow: TestApi;
  extend: (fixtures: FixtureDefinitions) => TestApi;
  step: <T>(title: string, body: () => T | Promise<T>) => Promise<T>;
  info: () => TestInfo;
}

export interface DescribeApi {
  (name: string, body: () => void): void;
  only: DescribeApi;
  skip: DescribeApi;
  fixme: DescribeApi;
  fail: DescribeApi;
  slow: DescribeApi;
}

export function createTestApi(
  modifier: TestModifier = "normal",
  fixtures: FixtureDefinitions = {},
): TestApi {
  const api = ((name: string, optionsOrBody: TestOptions | TestBody, maybeBody?: TestBody) => {
    if (typeof optionsOrBody === "function") {
      registerTest(name, optionsOrBody, modifier, fixtures);
      return;
    }
    if (typeof maybeBody !== "function") {
      throw new TypeError(`test '${name}' requires a test body`);
    }
    registerTest(name, maybeBody, modifier, fixtures, normalizeAnnotations(optionsOrBody));
  }) as TestApi;

  const variants: Partial<Record<TestModifier, TestApi>> = {};
  const variant = (next: TestModifier): TestApi => {
    variants[next] ??= createTestApi(next, fixtures);
    return variants[next];
  };

  Object.defineProperties(api, {
    only: { get: () => variant("only") },
    skip: { get: () => variant("skip") },
    fixme: { get: () => variant("fixme") },
    fail: { get: () => variant("fail") },
    slow: { get: () => variant("slow") },
  });
  api.extend = (extra: FixtureDefinitions) => createTestApi(modifier, { ...fixtures, ...extra });
  api.step = runStep;
  api.info = testInfo;

  return api;
}

export const test: TestApi = createTestApi();

function createDescribeApi(
  suiteType: SuiteType = "default",
  modifier: TestModifier | null = null,
): DescribeApi {
  const api = ((name: string, body: () => void) => {
    beginSuite(name, suiteType, modifier);
    try {
      body();
    } finally {
      endSuite();
    }
  }) as DescribeApi;

  const variants: Partial<Record<"only" | "skip" | "fixme" | "fail" | "slow", DescribeApi>> = {};
  const variant = (key: "only" | "skip" | "fixme" | "fail" | "slow"): DescribeApi => {
    variants[key] ??=
      key === "only" || key === "skip"
        ? createDescribeApi(key, modifier)
        : createDescribeApi("default", key);
    return variants[key];
  };

  Object.defineProperties(api, {
    only: { get: () => variant("only") },
    skip: { get: () => variant("skip") },
    fixme: { get: () => variant("fixme") },
    fail: { get: () => variant("fail") },
    slow: { get: () => variant("slow") },
  });

  return api;
}

export const describe: DescribeApi = createDescribeApi();

export const beforeAll = (body: HookBody, timeoutMs?: number): void => {
  registerHook("beforeAll", body, timeoutMs ?? null);
};
export const afterAll = (body: HookBody, timeoutMs?: number): void => {
  registerHook("afterAll", body, timeoutMs ?? null);
};
export const beforeEach = (body: HookBody, timeoutMs?: number): void => {
  registerHook("beforeEach", body, timeoutMs ?? null);
};
export const afterEach = (body: HookBody, timeoutMs?: number): void => {
  registerHook("afterEach", body, timeoutMs ?? null);
};

export const hookKinds: HookKind[] = ["beforeAll", "afterAll", "beforeEach", "afterEach"];
