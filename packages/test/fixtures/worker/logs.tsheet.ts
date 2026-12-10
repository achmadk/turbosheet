import { test } from "@turbosheet/test";

console.log("module loaded");

test("logs and passes", () => {
  console.log("hello from fixture");
  process.stderr.write("stderr from fixture\n");
  if (1 + 1 !== 2) throw new Error("unreachable");
});
