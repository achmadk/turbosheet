import { test } from "../../../packages/test/src/index.ts";

const fixtureTest = test.extend({
  broken: async ({}, use) => {
    throw new Error("fixture setup failed");
    await use("never");
  },
});

fixtureTest("fails in setup", () => {});
