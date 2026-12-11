import { test } from "../../../packages/test/src/index.ts";

test.only("focused", () => {});
test("skipped sibling", () => {
  throw new Error("must not run");
});
