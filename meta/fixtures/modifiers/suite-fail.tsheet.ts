import { describe, test } from "../../../packages/test/src/index.ts";

describe.fail("failing suite", () => {
  test("inside", () => {
    throw new Error("expected");
  });
});
