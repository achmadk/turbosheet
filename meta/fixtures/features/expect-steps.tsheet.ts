import { expect, test } from "../../../packages/test/src/index.ts";

test(
  "passes value assertions inside a step",
  { annotation: { type: "issue", description: "META-1" } },
  async () => {
    expect(1 + 1).toBe(2);
    expect({ nested: [1, 2] }).toEqual({ nested: [1, 2] });
    expect("turbo").toContain("urb");
    expect(() => {
      throw new Error("boom");
    }).toThrow("boom");

    await test.step("outer", async () => {
      await test.step("inner", async () => {
        expect(true).toBeTruthy();
      });
    });
  },
);

test("reads the current test info", async () => {
  const info = test.info();
  expect(info.title).toBe("reads the current test info");
  expect(info.retry).toBe(0);
  expect(info.workerIndex >= 0).toBe(true);
  info.annotations.push({ type: "note", description: null });
});
