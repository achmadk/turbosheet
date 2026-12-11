import { describe, test } from "../../../packages/test/src/index.ts";

describe.only("focused suite", () => {
  test("inside focused", () => {});
});

test("outside", () => {
  throw new Error("must not run");
});
