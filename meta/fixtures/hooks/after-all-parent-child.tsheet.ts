import {
  afterAll,
  describe,
  test,
} from "../../../packages/test/src/index.ts";

const events: string[] = [];

describe("outer", () => {
  afterAll(() => {
    events.push("outer afterAll");
    console.log(`afterAll order:${events.join(",")}`);
  });

  describe("inner", () => {
    afterAll(() => {
      events.push("inner afterAll");
    });

    test("runs", () => {});
  });
});
