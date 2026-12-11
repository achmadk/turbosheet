import { test } from "../../../packages/test/src/index.ts";

console.log("module loaded");

test("logs and passes", () => {
  console.log("hello from meta");
  console.error("stderr from meta");
});
