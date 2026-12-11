import {
  beforeAll,
  describe,
  test,
} from "../../../packages/test/src/index.ts";

describe("broken", () => {
  beforeAll(() => {
    throw new Error("before all failed");
  });

  test("never runs", () => {});
});
