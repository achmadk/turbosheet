import {
  afterAll,
  beforeAll,
  describe,
  test,
} from "../../../packages/test/src/index.ts";

let afterAllCount = 0;

describe("broken", () => {
  beforeAll(() => {
    throw new Error("before all failed");
  });
  afterAll(() => {
    afterAllCount += 1;
  });

  test("never runs", () => {});
});

test("after all ran", () => {
  if (afterAllCount !== 1) {
    throw new Error(`afterAll ran ${afterAllCount} times`);
  }
});
