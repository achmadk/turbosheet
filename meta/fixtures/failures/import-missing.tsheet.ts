import { test } from "../../../packages/test/src/index.ts";
import { missing } from "../support/missing.ts";

test("never runs", () => {
  missing();
});
