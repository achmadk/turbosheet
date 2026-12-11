import { test } from "../../../packages/test/src/index.ts";

test("asserts", () => {
  if (2 + 2 !== 5) throw new Error("assertion failed");
});
