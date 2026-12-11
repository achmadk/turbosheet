import {
  afterEach,
  beforeEach,
  test,
} from "../../../packages/test/src/index.ts";

let calls = 0;
let cleaned = false;

beforeEach(() => {
  calls += 1;
  if (calls === 1) throw new Error("before each failed");
});

afterEach(() => {
  cleaned = true;
});

test("fails in before each", () => {});

test("after each ran", () => {
  if (!cleaned) throw new Error("afterEach did not run");
});
