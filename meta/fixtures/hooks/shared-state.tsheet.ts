import { beforeEach, test } from "../../../packages/test/src/index.ts";

let value = 0;

beforeEach(() => {
  value = 7;
});

test("sees hook state", () => {
  if (value !== 7) throw new Error(`expected 7, got ${value}`);
});
