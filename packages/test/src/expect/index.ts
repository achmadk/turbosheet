/**
 * Public `expect`. Web-first assertions poll the native engine; value
 * assertions are synchronous and fail closed.
 */

import { createRequire } from "node:module";
import { createValueExpectation, type ValueExpectation } from "./value.ts";

export type { ValueExpectation } from "./value.ts";

export interface MatcherOptions {
  timeout?: number;
  pollingInterval?: number;
  message?: string;
}

export interface EngineExpectation {
  readonly not: EngineExpectation;
  toBeVisible(options?: MatcherOptions): Promise<void>;
  toBeHidden(options?: MatcherOptions): Promise<void>;
  toHaveText(expected: string | RegExp, options?: MatcherOptions): Promise<void>;
  toContainText(expected: string | RegExp, options?: MatcherOptions): Promise<void>;
  toHaveAttribute(name: string, value: string | RegExp, options?: MatcherOptions): Promise<void>;
  toBeEnabled(options?: MatcherOptions): Promise<void>;
  toBeDisabled(options?: MatcherOptions): Promise<void>;
  toHaveValue(value: string | RegExp, options?: MatcherOptions): Promise<void>;
  toHaveURL(url: string | RegExp, options?: MatcherOptions): Promise<void>;
  toHaveTitle(title: string | RegExp, options?: MatcherOptions): Promise<void>;
  toHaveCount(count: number, options?: MatcherOptions): Promise<void>;
  toBeAttached(options?: MatcherOptions): Promise<void>;
  toBeInViewport(options?: MatcherOptions): Promise<void>;
  toHaveClass(value: string | RegExp, options?: MatcherOptions): Promise<void>;
  toHaveCSS(name: string, value: string | RegExp, options?: MatcherOptions): Promise<void>;
  toBeFocused(options?: MatcherOptions): Promise<void>;
  toBeChecked(options?: MatcherOptions): Promise<void>;
  toBeEditable(options?: MatcherOptions): Promise<void>;
  toBeEmpty(options?: MatcherOptions): Promise<void>;
  toHaveScreenshot(name?: string, options?: MatcherOptions): Promise<void>;
  toHaveNoAccessibilityViolations(options?: MatcherOptions): Promise<void>;
}

/** Playwright matcher names. napi exposes the native `to_*` methods in camelCase, so the names match directly. */
const WEB_FIRST = [
  "toBeVisible",
  "toBeHidden",
  "toHaveText",
  "toContainText",
  "toHaveAttribute",
  "toBeEnabled",
  "toBeDisabled",
  "toHaveValue",
  "toHaveURL",
  "toHaveTitle",
  "toHaveCount",
  "toBeAttached",
  "toBeInViewport",
  "toHaveClass",
  "toHaveCSS",
  "toBeFocused",
  "toBeChecked",
  "toBeEditable",
  "toBeEmpty",
  "toHaveScreenshot",
  "toHaveNoAccessibilityViolations",
] as const;

type NativeMatcher = (...args: unknown[]) => Promise<void>;
type NativeExpectation = {
  readonly not: NativeExpectation;
  [matcher: string]: NativeMatcher | NativeExpectation;
};

export type EngineExpectFactory = (target: unknown) => NativeExpectation;

let factory: EngineExpectFactory | null = null;

/** Test seam: replace the native engine without touching a browser. */
export function setEngineExpect(next: EngineExpectFactory | null): void {
  factory = next;
}

export function resetEngineExpect(): void {
  factory = null;
}

function loadEngineExpect(): EngineExpectFactory {
  if (factory) return factory;
  const require = createRequire(import.meta.url);
  // shortcut: in this repo the root package is not linked into node_modules, so
  // fall back to its entry point; drop the fallback once turbosheet is published.
  let native: { expect?: unknown };
  try {
    native = require("turbosheet") as { expect?: unknown };
  } catch {
    native = require("../../../../index.js") as { expect?: unknown };
  }
  if (typeof native.expect !== "function") {
    throw new Error(
      "expect(locator) requires the turbosheet native binding, which does not export expect",
    );
  }
  return (target: unknown) => (native.expect as EngineExpectFactory)(target);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasStringKeys(value: Record<string, unknown>, keys: string[]): boolean {
  return keys.every((key) => typeof value[key] === "string");
}

/** Matches the native check: `selector` + `pageId`. */
export function isEngineLocator(value: unknown): boolean {
  return isRecord(value) && hasStringKeys(value, ["selector", "pageId"]);
}

/** Matches the native check: `browserId` + `contextId` + `pageId`. */
export function isEnginePage(value: unknown): boolean {
  return isRecord(value) && hasStringKeys(value, ["browserId", "contextId", "pageId"]);
}

/**
 * The public expectation. Web-first matchers poll the engine; value matchers
 * are synchronous. Which half works depends on the target passed to `expect`.
 */
export interface Expectation extends ValueExpectation, EngineExpectation {
  readonly not: Expectation;
}

function toEngineExpectation(native: NativeExpectation): EngineExpectation {
  const api: Record<string, unknown> = {
    get not() {
      return toEngineExpectation(native.not);
    },
  };

  for (const name of WEB_FIRST) {
    api[name] = (...args: unknown[]) => {
      const matcher = native[name];
      if (typeof matcher !== "function") {
        throw new Error(`the native engine does not implement ${name}`);
      }
      return matcher.apply(native, args);
    };
  }

  return api as unknown as EngineExpectation;
}

/** A lazy fixture method returns a thenable; await it before choosing a half. */
function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    (typeof value === "object" || typeof value === "function") &&
    value !== null &&
    typeof (value as { then?: unknown }).then === "function"
  );
}

function toDeferredExpectation(pending: PromiseLike<unknown>, negate = false): EngineExpectation {
  const api: Record<string, unknown> = {
    get not() {
      return toDeferredExpectation(pending, !negate);
    },
  };

  for (const name of WEB_FIRST) {
    api[name] = (...args: unknown[]) =>
      Promise.resolve(pending).then((resolved) => {
        const assertion = expect(resolved) as unknown as Record<string, NativeExpectation>;
        const target = negate ? assertion.not : assertion;
        const matcher = target[name];
        if (typeof matcher !== "function") {
          throw new Error(`the native engine does not implement ${name}`);
        }
        return matcher.apply(target, args);
      });
  }

  return api as unknown as EngineExpectation;
}

export function expect(target: unknown): Expectation {
  if (isThenable(target)) {
    return toDeferredExpectation(target) as unknown as Expectation;
  }
  if (isEngineLocator(target) || isEnginePage(target)) {
    return toEngineExpectation(loadEngineExpect()(target)) as Expectation;
  }
  return createValueExpectation(target) as Expectation;
}
