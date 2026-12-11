import { test } from "../../../packages/test/src/index.ts";

let attempts = 0;

test("flaky", () => {
  attempts += 1;
  if (attempts === 1) throw new Error("first attempt");
});
