import { test } from "../../../packages/test/src/index.ts";

const { double } = await import("../support/helper.ts");

test("imports a helper dynamically", () => {
  if (double(3) !== 6) throw new Error("dynamic import failed");
});
