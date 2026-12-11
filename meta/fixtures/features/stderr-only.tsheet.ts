import { test } from "../../../packages/test/src/index.ts";

test("writes only to stderr", () => {
  console.error("only stderr");
});
