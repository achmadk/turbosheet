import { test } from "../../../packages/test/src/index.ts";

test("writes to stderr", () => {
  console.error("error channel");
});
