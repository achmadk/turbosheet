import { test } from "../../../packages/test/src/index.ts";
import { double } from "../support/helper.ts";

test("imports a helper statically", () => {
  if (double(2) !== 4) throw new Error("static import failed");
});
