import {
  afterAll,
  describe,
  test,
} from "../../../packages/test/src/index.ts";

let afterAllCount = 0;

describe("first", () => {
  afterAll(() => {
    afterAllCount += 1;
  });

  test("runs", () => {});
});

describe("second", () => {
  test("after all ran once", () => {
    if (afterAllCount !== 1) {
      throw new Error(`afterAll ran ${afterAllCount} times`);
    }
  });
});
