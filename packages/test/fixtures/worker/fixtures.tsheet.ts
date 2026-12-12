import { afterEach, test } from "@turbosheet/test";

const events: string[] = [];

const fixtureTest = test.extend({
  value: async (_fixtures, use) => {
    events.push("setup");
    await use("value");
    events.push("teardown");
  },
  workerValue: [
    async (_fixtures, use) => {
      events.push("worker setup");
      await use({ count: 0 });
      console.log("worker teardown");
    },
    { scope: "worker" },
  ],
});

afterEach(() => {
  events.push("afterEach");
});

fixtureTest("uses fixtures", async ({ value, workerValue }) => {
  events.push(`body ${value as string}`);
  (workerValue as { count: number }).count += 1;
  console.log(events.join(","));
});
