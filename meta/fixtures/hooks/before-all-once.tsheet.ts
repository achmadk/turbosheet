import {
  beforeAll,
  describe,
  test,
} from "../../../packages/test/src/index.ts";

let calls = 0;

describe("suite", () => {
  beforeAll(() => {
    calls += 1;
  });

  test("first sees one call", () => {
    if (calls !== 1) throw new Error(`expected 1, got ${calls}`);
  });

  test("second sees one call", () => {
    if (calls !== 1) throw new Error(`expected 1, got ${calls}`);
  });
});
