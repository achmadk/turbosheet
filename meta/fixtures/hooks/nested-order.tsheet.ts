import {
  beforeAll,
  beforeEach,
  describe,
  test,
} from "../../../packages/test/src/index.ts";

const events: string[] = [];

describe("parent", () => {
  beforeAll(() => {
    events.push("parent beforeAll");
  });
  beforeEach(() => {
    events.push("parent beforeEach");
  });

  describe("child", () => {
    beforeAll(() => {
      events.push("child beforeAll");
    });
    beforeEach(() => {
      events.push("child beforeEach");
    });

    test("observes hook order", () => {
      events.push("body");
      const expected = [
        "parent beforeAll",
        "child beforeAll",
        "parent beforeEach",
        "child beforeEach",
        "body",
      ];
      if (events.join(",") !== expected.join(",")) {
        throw new Error(`unexpected hook order: ${events.join(",")}`);
      }
    });
  });
});
