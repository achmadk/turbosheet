import { test } from "../../../packages/test/src/index.ts";

test.skip("skipped", () => {
  throw new Error("must not run");
});
