import { afterEach, test } from "../../../packages/test/src/index.ts";

let cleaned = false;

afterEach(() => {
  cleaned = true;
});

test("fails", () => {
  throw new Error("boom");
});

test("cleanup ran", () => {
  if (!cleaned) throw new Error("afterEach did not run");
});
