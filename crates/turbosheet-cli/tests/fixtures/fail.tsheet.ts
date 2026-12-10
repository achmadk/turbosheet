import { test } from "../../../../packages/test/src/index.ts";

test("fails deliberately", () => {
  throw new Error("deliberate failure");
});
