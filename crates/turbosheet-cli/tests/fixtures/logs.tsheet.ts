declare const process: { stderr: { write(chunk: string): void } };
import { test } from "../../../../packages/test/src/index.ts";

console.log("module loaded");

test("logs and passes", () => {
  console.log("hello from fixture");
  process.stderr.write("stderr from fixture\n");
});
