import {
  beforeEach,
  describe,
  test,
} from "../../../packages/test/src/index.ts";

const events: string[] = [];

describe("parent", () => {
  beforeEach(() => {
    events.push("parent beforeEach");
  });

  describe("child", () => {
    beforeEach(() => {
      events.push("child beforeEach");
    });

    test("sees both hooks", () => {
      const expected = ["parent beforeEach", "child beforeEach"];
      if (events.join(",") !== expected.join(",")) {
        throw new Error(`unexpected hook order: ${events.join(",")}`);
      }
    });
  });
});
