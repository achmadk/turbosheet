import { test } from "../../../packages/test/src/index.ts";

let attempts = 0;

test("always fails", () => {
  attempts += 1;
  throw new Error(`attempt ${attempts}`);
});
