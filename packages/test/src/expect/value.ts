/**
 * Synchronous value assertions. They never poll: a mismatched value fails on
 * the first call with the expected and received values in the message.
 */

import { inspect } from "node:util";

export interface ValueExpectation {
  readonly not: ValueExpectation;
  toBe(expected: unknown): void;
  toEqual(expected: unknown): void;
  toContain(expected: unknown): void;
  toThrow(expected?: string | RegExp | ErrorConstructor): void;
  toMatch(expected: string | RegExp): void;
  toBeTruthy(): void;
  toBeFalsy(): void;
}

type Failure = {
  name: string;
  expected: unknown;
  hasExpected: boolean;
  detail?: string;
};

function formatFailure(actual: unknown, failure: Failure, negated: boolean): string {
  const args = failure.hasExpected ? "expected" : "";
  const lines = [`expect(received).${negated ? "not." : ""}${failure.name}(${args})`, ""];
  if (failure.hasExpected) {
    lines.push(`Expected: ${negated ? "not " : ""}${inspect(failure.expected)}`);
  }
  lines.push(`Received: ${inspect(actual)}`);
  if (failure.detail) lines.push("", failure.detail);
  return lines.join("\n");
}

export function createValueExpectation(actual: unknown, negated = false): ValueExpectation {
  const check = (ok: boolean, failure: Failure): void => {
    if (negated ? !ok : ok) return;
    throw new Error(formatFailure(actual, failure, negated));
  };

  const expectation: ValueExpectation = {
    get not() {
      return createValueExpectation(actual, !negated);
    },

    toBe(expected) {
      check(Object.is(actual, expected), { name: "toBe", expected, hasExpected: true });
    },

    toEqual(expected) {
      check(deepEqual(actual, expected), { name: "toEqual", expected, hasExpected: true });
    },

    toContain(expected) {
      const ok =
        typeof actual === "string"
          ? actual.includes(String(expected))
          : Array.isArray(actual)
            ? actual.includes(expected)
            : actual instanceof Set
              ? actual.has(expected)
              : false;
      check(ok, {
        name: "toContain",
        expected,
        hasExpected: true,
        detail: "toContain supports strings, arrays, and Sets.",
      });
    },

    toThrow(expected) {
      if (typeof actual !== "function") {
        throw new TypeError(
          `expect(received).toThrow(expected) requires a function, received ${inspect(actual)}`,
        );
      }

      let thrown: unknown;
      let threw = false;
      try {
        (actual as () => unknown)();
      } catch (error) {
        threw = true;
        thrown = error;
      }

      const message = thrown instanceof Error ? thrown.message : String(thrown);
      const matches =
        expected === undefined
          ? true
          : typeof expected === "string"
            ? message.includes(expected)
            : expected instanceof RegExp
              ? expected.test(message)
              : thrown instanceof expected;

      check(threw && matches, {
        name: "toThrow",
        expected: expected ?? "(any error)",
        hasExpected: expected !== undefined,
        detail: threw ? `Thrown: ${inspect(thrown)}` : "The function did not throw.",
      });
    },

    toMatch(expected) {
      const subject = typeof actual === "string" ? actual : String(actual);
      const ok = expected instanceof RegExp ? expected.test(subject) : subject.includes(expected);
      check(ok, { name: "toMatch", expected, hasExpected: true });
    },

    toBeTruthy() {
      check(Boolean(actual), { name: "toBeTruthy", expected: undefined, hasExpected: false });
    },

    toBeFalsy() {
      check(!actual, { name: "toBeFalsy", expected: undefined, hasExpected: false });
    },
  };

  return expectation;
}

/**
 * Structural equality for arrays and plain objects. Dates compare by time,
 * RegExps by source and flags, and NaN equals NaN. Everything else (class
 * instances, Maps, Sets, typed arrays) compares by identity.
 */
export function deepEqual(
  left: unknown,
  right: unknown,
  seen: WeakMap<object, WeakSet<object>> = new WeakMap(),
): boolean {
  if (Object.is(left, right)) return true;
  if (typeof left !== "object" || left === null) return false;
  if (typeof right !== "object" || right === null) return false;

  const a = left as Record<string, unknown>;
  const b = right as Record<string, unknown>;

  if (left instanceof Date || right instanceof Date) {
    return left instanceof Date && right instanceof Date && left.getTime() === right.getTime();
  }
  if (left instanceof RegExp || right instanceof RegExp) {
    return left instanceof RegExp && right instanceof RegExp && String(left) === String(right);
  }

  const leftIsArray = Array.isArray(left);
  if (leftIsArray !== Array.isArray(right)) return false;
  if (!leftIsArray) {
    const prototype = Object.getPrototypeOf(left);
    if (prototype !== Object.prototype && prototype !== null) return false;
    if (Object.getPrototypeOf(right) !== prototype) return false;
  }

  const paired = seen.get(left) ?? new WeakSet();
  if (paired.has(right)) return true;
  paired.add(right);
  seen.set(left, paired);

  if (leftIsArray) {
    const rightArray = right as unknown[];
    if (left.length !== rightArray.length) return false;
    return left.every((item, index) => deepEqual(item, rightArray[index], seen));
  }

  const leftKeys = Object.keys(a);
  if (leftKeys.length !== Object.keys(b).length) return false;
  return leftKeys.every((key) => Object.hasOwn(b, key) && deepEqual(a[key], b[key], seen));
}
