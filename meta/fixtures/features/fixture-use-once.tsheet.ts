import { test } from "../../../packages/test/src/index.ts";

const fixtureTest = test.extend({
  repeated: async ({}, use) => {
    await use("first");
    await use("second");
  },
});

fixtureTest("uses a fixture twice", ({ repeated }) => {
  if (repeated !== "first") throw new Error("unexpected fixture value");
});
