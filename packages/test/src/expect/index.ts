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

/** Playwright matcher names mapped to the native engine's methods. */
const WEB_FIRST: Record<string, string> = {
  toBeVisible: "to_be_visible",
  toBeHidden: "to_be_hidden",
  toHaveText: "to_have_text",
  toContainText: "to_contain_text",
  toHaveAttribute: "to_have_attribute",
  toBeEnabled: "to_be_enabled",
  toBeDisabled: "to_be_disabled",
  toHaveValue: "to_have_value",
  toHaveURL: "to_have_url",
  toHaveTitle: "to_have_title",
  toHaveCount: "to_have_count",
  toBeAttached: "to_be_attached",
  toBeInViewport: "to_be_in_viewport",
  toHaveClass: "to_have_class",
  toHaveCSS: "to_have_css",
  toBeFocused: "to_be_focused",
  toBeChecked: "to_be_checked",
  toBeEditable: "to_be_editable",
  toBeEmpty: "to_be_empty",
  toHaveScreenshot: "to_have_screenshot",
  toHaveNoAccessibilityViolations: "to_have_no_accessibility_violations",
};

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

/** Matches the native check: `selector` + `page_id`. */
export function isEngineLocator(value: unknown): boolean {
  return isRecord(value) && hasStringKeys(value, ["selector", "page_id"]);
}

/** Matches the native check: `browser_id` + `context_id` + `page_id`. */
export function isEnginePage(value: unknown): boolean {
  return isRecord(value) && hasStringKeys(value, ["browser_id", "context_id", "page_id"]);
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

  for (const [name, nativeName] of Object.entries(WEB_FIRST)) {
    api[name] = (...args: unknown[]) => {
      const matcher = native[nativeName];
      if (typeof matcher !== "function") {
        throw new Error(`the native engine does not implement ${nativeName}`);
      }
      return matcher(...args);
    };
  }

  return api as unknown as EngineExpectation;
}

export function expect(target: unknown): Expectation {
  if (isEngineLocator(target) || isEnginePage(target)) {
    return toEngineExpectation(loadEngineExpect()(target)) as Expectation;
  }
  return createValueExpectation(target) as Expectation;
}
