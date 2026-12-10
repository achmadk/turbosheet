import { test } from "@turbosheet/test";

const state = { count: 0 };

test("first mutation", () => {
  state.count += 1;
});

test("second test sees the mutation", () => {
  if (state.count !== 1) throw new Error(`expected shared count 1, received ${state.count}`);
  state.count += 1;
});
