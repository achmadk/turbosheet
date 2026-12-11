import { test } from "../../../packages/test/src/index.ts";

test.fail("expected failure", () => {
  throw new Error("expected");
});
