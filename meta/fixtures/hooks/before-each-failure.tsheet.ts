import { beforeEach, test } from "../../../packages/test/src/index.ts";

beforeEach(() => {
  throw new Error("before each failed");
});

test("blocked", () => {});
