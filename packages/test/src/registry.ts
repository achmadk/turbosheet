/**
 * Live test registration. Test bodies, hooks, and fixtures are stored as
 * functions; nothing is serialized or reconstructed.
 */

import type {
  HookDefinition,
  HookKind,
  SuiteDefinition,
  SuiteType,
  TestAnnotation as ProtocolAnnotation,
  TestDefinition,
  TestModifier,
} from "./protocol.ts";

export type TestAnnotation = ProtocolAnnotation;

export type TestBody = (fixtures: Record<string, unknown>) => unknown | Promise<unknown>;
export type HookBody = (fixtures: Record<string, unknown>) => unknown | Promise<unknown>;

export type FixtureUse<T = unknown> = (value: T) => Promise<void>;
export type FixtureFunction<T = unknown> = (
  fixtures: Record<string, unknown>,
  use: FixtureUse<T>,
) => unknown | Promise<unknown>;

export interface FixtureOptions {
  scope?: "test" | "worker";
}

export type FixtureDefinition = FixtureFunction | [FixtureFunction, FixtureOptions];

export type FixtureDefinitions = Record<string, FixtureDefinition>;

export interface TestOptions {
  annotation?: TestAnnotation | TestAnnotation[];
}

export interface TestInfo {
  title: string;
  titlePath: string[];
  retry: number;
  workerIndex: number;
  annotations: TestAnnotation[];
}

export interface RegisteredTest {
  definition: TestDefinition;
  function: TestBody;
  fixtures: FixtureDefinitions;
  annotations: TestAnnotation[];
}

export interface RegisteredHook {
  definition: HookDefinition;
  function: HookBody;
}

export interface RegisteredSuite {
  path: string[];
  suiteType: SuiteType;
  modifier: TestModifier | null;
}

export interface CollectedDefinitions {
  tests: TestDefinition[];
  hooks: HookDefinition[];
  suites: SuiteDefinition[];
}

interface SuiteFrame {
  path: string[];
  suiteType: SuiteType;
  modifier: TestModifier | null;
}

interface RegistryState {
  tests: RegisteredTest[];
  hooks: RegisteredHook[];
  suites: RegisteredSuite[];
  suiteStack: SuiteFrame[];
  nextTestId: number;
  nextHookId: number;
}

const state: RegistryState = {
  tests: [],
  hooks: [],
  suites: [],
  suiteStack: [],
  nextTestId: 0,
  nextHookId: 0,
};

export function resetRegistry(): void {
  state.tests = [];
  state.hooks = [];
  state.suites = [];
  state.suiteStack = [];
  state.nextTestId = 0;
  state.nextHookId = 0;
}

export function registerTest(
  name: string,
  body: TestBody,
  modifier: TestModifier,
  fixtures: FixtureDefinitions,
  annotations: TestAnnotation[] = [],
): string {
  state.nextTestId += 1;
  const id = `t${state.nextTestId}`;
  state.tests.push({
    definition: {
      id,
      name,
      suitePath: state.suiteStack.map((frame) => frame.path[frame.path.length - 1] ?? ""),
      modifier,
      timeoutMs: null,
    },
    function: body,
    fixtures,
    annotations,
  });
  return id;
}

export function normalizeAnnotations(options?: TestOptions): TestAnnotation[] {
  if (!options?.annotation) return [];
  const list = Array.isArray(options.annotation) ? options.annotation : [options.annotation];
  return list.map((annotation) => {
    if (typeof annotation?.type !== "string" || annotation.type.length === 0) {
      throw new TypeError("test annotation requires a non-empty type");
    }
    return { type: annotation.type, description: annotation.description ?? null };
  });
}

let currentInfo: TestInfo | null = null;

/** Throws when called outside a running test, so misuse is never silent. */
export function testInfo(): TestInfo {
  if (!currentInfo) {
    throw new Error("test.info() can only be called while a test is running");
  }
  return currentInfo;
}

export async function runWithInfo<T>(info: TestInfo, body: () => Promise<T>): Promise<T> {
  const previous = currentInfo;
  currentInfo = info;
  try {
    return await body();
  } finally {
    currentInfo = previous;
  }
}

export function beginSuite(
  name: string,
  suiteType: SuiteType,
  modifier: TestModifier | null,
): void {
  const parentPath = state.suiteStack.at(-1)?.path ?? [];
  const path = [...parentPath, name];
  state.suites.push({ path, suiteType, modifier });
  state.suiteStack.push({ path, suiteType, modifier });
}

export function endSuite(): void {
  if (state.suiteStack.length === 0) {
    throw new Error("endSuite called without a matching beginSuite");
  }
  state.suiteStack.pop();
}

export function currentSuitePath(): string[] {
  return state.suiteStack.at(-1)?.path ?? [];
}

export function registerHook(
  kind: HookKind,
  body: HookBody,
  timeoutMs: number | null = null,
): string {
  state.nextHookId += 1;
  const id = `h${state.nextHookId}`;
  const suitePath = currentSuitePath();
  state.hooks.push({
    definition: { id, kind, suitePath, timeoutMs },
    function: body,
  });
  return id;
}

export function getRegistry(): {
  tests: RegisteredTest[];
  hooks: RegisteredHook[];
  suites: RegisteredSuite[];
  collectedDefinitions: () => CollectedDefinitions;
} {
  return {
    tests: state.tests,
    hooks: state.hooks,
    suites: state.suites,
    collectedDefinitions,
  };
}

export function collectedDefinitions(): CollectedDefinitions {
  const hasFocus =
    state.tests.some((test) => test.definition.modifier === "only") ||
    state.suites.some((suite) => suite.suiteType === "only");

  return {
    tests: state.tests.map((test) => {
      const focused =
        test.definition.modifier === "only" ||
        state.suites.some(
          (suite) =>
            suite.suiteType === "only" &&
            test.definition.suitePath.length >= suite.path.length &&
            suite.path.every((segment, index) => test.definition.suitePath[index] === segment),
        );

      const modifier = effectiveModifier(test.definition.suitePath, test.definition.modifier);
      return {
        ...test.definition,
        modifier: hasFocus && !focused ? "skip" : modifier,
      };
    }),
    hooks: state.hooks.map((hook) => ({ ...hook.definition })),
    suites: state.suites.map((suite) => ({ path: [...suite.path], suiteType: suite.suiteType })),
  };
}

function effectiveModifier(suitePath: string[], testModifier: TestModifier): TestModifier {
  const ancestors = suitesForPath(suitePath);
  const suiteSkip = ancestors.some(
    (suite) => suite.suiteType === "skip" || suite.modifier === "skip",
  );
  const suiteFixme = ancestors.some((suite) => suite.modifier === "fixme");
  const suiteFail = ancestors.some((suite) => suite.modifier === "fail");
  const suiteSlow = ancestors.some((suite) => suite.modifier === "slow");

  if (testModifier === "skip" || suiteSkip) return "skip";
  if (testModifier === "fixme" || suiteFixme) return "fixme";
  if (testModifier === "fail" || suiteFail) return "fail";
  if (testModifier === "slow" || suiteSlow) return "slow";
  return testModifier;
}

function suitesForPath(path: string[]): RegisteredSuite[] {
  return state.suites.filter(
    (suite) =>
      path.length >= suite.path.length &&
      suite.path.every((segment, index) => path[index] === segment),
  );
}

export function findTest(id: string): RegisteredTest | undefined {
  return state.tests.find((test) => test.definition.id === id);
}

export function findHook(id: string): RegisteredHook | undefined {
  return state.hooks.find((hook) => hook.definition.id === id);
}

export function registeredTestCount(): number {
  return state.tests.length;
}

export function effectiveModifierFor(test: RegisteredTest): TestModifier {
  return effectiveModifier(test.definition.suitePath, test.definition.modifier);
}

export function hasFocusedTests(): boolean {
  return (
    state.tests.some((test) => test.definition.modifier === "only") ||
    state.suites.some((suite) => suite.suiteType === "only")
  );
}

export function focused(path: string[], modifier: TestModifier): boolean {
  if (modifier === "only") return true;
  return state.suites.some(
    (suite) =>
      suite.suiteType === "only" &&
      path.length >= suite.path.length &&
      suite.path.every((segment, index) => path[index] === segment),
  );
}
