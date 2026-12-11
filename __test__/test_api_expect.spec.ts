import { afterEach, describe, expect as vitestExpect, it } from "vite-plus/test";
import { expect, resetEngineExpect, setEngineExpect } from "../packages/test/src/expect/index";

afterEach(() => {
  resetEngineExpect();
});

describe("value assertions", () => {
  it("passes and negates", () => {
    expect(1).toBe(1);
    expect(1).not.toBe(2);
    expect({ a: [1, { b: 2 }] }).toEqual({ a: [1, { b: 2 }] });
  });

  it("reports expected and received on failure", () => {
    vitestExpect(() => expect(1).toBe(2)).toThrow(/expect\(received\)\.toBe\(expected\)/);
    vitestExpect(() => expect(1).toBe(2)).toThrow(/Expected: 2/);
    vitestExpect(() => expect(1).toBe(2)).toThrow(/Received: 1/);
    vitestExpect(() => expect(1).not.toBe(1)).toThrow(/expect\(received\)\.not\.toBe/);
  });

  it("compares cyclic structures without recursing forever", () => {
    const left: Record<string, unknown> = { name: "a" };
    left.self = left;
    const right: Record<string, unknown> = { name: "a" };
    right.self = right;

    expect(left).toEqual(right);
  });

  it("fails toThrow when the function returns", () => {
    vitestExpect(() => expect(() => 1).toThrow()).toThrow(/did not throw/);
    expect(() => {
      throw new Error("boom");
    }).toThrow("boom");
  });

  it("checks truthiness, containment, and matches", () => {
    expect("abc").toContain("b");
    expect([1, 2]).toContain(2);
    expect("abc").toMatch(/b/);
    expect(1).toBeTruthy();
    expect(0).toBeFalsy();
  });
});

describe("engine assertions", () => {
  it("delegates web-first matchers to the native engine", async () => {
    const calls: string[] = [];
    const make = (prefix: string) => ({
      to_be_visible: async () => {
        calls.push(`${prefix}to_be_visible`);
      },
      to_have_text: async (value: unknown) => {
        calls.push(`${prefix}to_have_text:${String(value)}`);
      },
    });

    setEngineExpect(() => {
      const root = make("") as Record<string, unknown>;
      root.not = make("not.");
      return root as never;
    });

    const locator = { selector: "#card", page_id: "p1" };
    await expect(locator).toHaveText("Receipt");
    await expect(locator).not.toBeVisible();

    vitestExpect(calls).toEqual(["to_have_text:Receipt", "not.to_be_visible"]);
  });

  it("treats an unknown object as a value", () => {
    const value = { selector: "#card" };
    expect(value).toEqual({ selector: "#card" });
  });
});
