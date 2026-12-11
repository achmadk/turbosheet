import { test } from "../../../packages/test/src/index.ts";

let tornDown = false;

const fixtureTest = test.extend({
  value: async ({}, use) => {
    await use(42);
    tornDown = true;
  },
});

fixtureTest("uses a test fixture", ({ value }) => {
  if (value !== 42) throw new Error(`expected 42, got ${String(value)}`);
});

fixtureTest("tears the fixture down", () => {
  if (!tornDown) throw new Error("fixture was not torn down");
});
