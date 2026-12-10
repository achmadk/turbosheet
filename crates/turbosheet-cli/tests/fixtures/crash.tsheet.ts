declare const process: { exit(code: number): never };
import { test } from "../../../../packages/test/src/index.ts";

test("crashes the worker", () => {
  process.exit(7);
});

test("runs after the crash", () => {});
