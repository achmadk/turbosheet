import { test } from "../../../packages/test/src/index.ts";

test("reports an assertion", () => {
  throw new Error("expected 1 to equal 2");
});
