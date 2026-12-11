import { afterEach, test } from "../../../packages/test/src/index.ts";

afterEach(() => {
  throw new Error("after each failed");
});

test("body passes", () => {});
