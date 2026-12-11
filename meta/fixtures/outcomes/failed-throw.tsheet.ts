import { test } from "../../../packages/test/src/index.ts";

test("throws", () => {
  throw new Error("boom");
});
