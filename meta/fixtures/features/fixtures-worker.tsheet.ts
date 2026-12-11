import { test } from "../../../packages/test/src/index.ts";

const fixtureTest = test.extend({
  counter: [
    async ({}, use) => {
      await use({ value: 0 });
    },
    { scope: "worker" },
  ],
});

fixtureTest("first test", ({ counter }) => {
  const state = counter as { value: number };
  if (state.value !== 0) throw new Error(`expected 0, got ${state.value}`);
  state.value += 1;
});

fixtureTest("second test", ({ counter }) => {
  const state = counter as { value: number };
  if (state.value !== 1) throw new Error(`expected 1, got ${state.value}`);
});
