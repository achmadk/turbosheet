import {
  beforeAll,
  describe,
  test,
} from "../../../packages/test/src/index.ts";

const events: string[] = [];

describe("outer", () => {
  beforeAll(() => {
    events.push("outer");
  });

  describe("middle", () => {
    beforeAll(() => {
      events.push("middle");
    });

    describe("inner", () => {
      beforeAll(() => {
        events.push("inner");
      });

      test("sees three hooks", () => {
        if (events.join(",") !== "outer,middle,inner") {
          throw new Error(`unexpected order: ${events.join(",")}`);
        }
      });
    });
  });
});
