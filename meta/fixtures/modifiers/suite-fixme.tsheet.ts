import { describe, test } from "../../../packages/test/src/index.ts";

describe.fixme("fixme suite", () => {
  test("inside", () => {
    throw new Error("must not run");
  });
});
