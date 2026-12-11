import { describe, test } from "../../../packages/test/src/index.ts";

describe.skip("skipped suite", () => {
  test("inside", () => {
    throw new Error("must not run");
  });
});
