import { test } from "../../../packages/test/src/index.ts";

const events: string[] = [];

const fixtureTest = test.extend({
  a: async ({}, use) => {
    events.push("setup a");
    await use("a");
    events.push("teardown a");
  },
  b: async ({}, use) => {
    events.push("setup b");
    await use("b");
    events.push("teardown b");
  },
});

fixtureTest("uses two fixtures", () => {
  events.push("body");
});

test("tears down in reverse", () => {
  const expected = ["setup a", "setup b", "body", "teardown b", "teardown a"];
  if (events.join(",") !== expected.join(",")) {
    throw new Error(`unexpected teardown order: ${events.join(",")}`);
  }
});
