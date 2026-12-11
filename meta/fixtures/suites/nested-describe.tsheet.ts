import { describe, test } from "../../../packages/test/src/index.ts";

describe("outer", () => {
  describe("middle", () => {
    describe("inner", () => {
      test("passes deep", () => {});
    });
  });
});
