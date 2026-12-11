import { test } from "../../../packages/test/src/index.ts";

let state = 0;

test("writes module state", () => {
  state = 5;
});

test("reads module state", () => {
  if (state !== 5) throw new Error(`expected 5, got ${state}`);
});
