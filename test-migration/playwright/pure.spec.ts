import { test, expect } from "@playwright/test";

test.describe("arithmetic", () => {
  test("adds", async () => {
    expect(1 + 1).toBe(2);
  });
});
