import {
  afterEach,
  beforeEach,
  describe,
  test,
} from "../../../packages/test/src/index.ts";

const events: string[] = [];

describe("parent", () => {
  beforeEach(() => {
    events.push("parent before");
  });
  afterEach(() => {
    events.push("parent after");
  });

  describe("child", () => {
    beforeEach(() => {
      events.push("child before");
    });
    afterEach(() => {
      events.push("child after");
    });

    test("first", () => {
      events.push("first body");
    });

    test("sees teardown order", () => {
      const expected = [
        "parent before",
        "child before",
        "first body",
        "child after",
        "parent after",
      ];
      if (events.slice(0, expected.length).join(",") !== expected.join(",")) {
        throw new Error(`unexpected teardown order: ${events.join(",")}`);
      }
    });
  });
});
