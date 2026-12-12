import { test } from "@turbosheet/test";

console.log("module loaded");

test("logs and passes", () => {
  console.log("hello from fixture");
  process.stderr.write("stderr from fixture\n");
  // eslint-disable-next-line no-constant-condition -- proves the body is not reported as failed
  if (1 + 1 !== 2) throw new Error("unreachable");
});
