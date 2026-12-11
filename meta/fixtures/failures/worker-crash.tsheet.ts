import { test } from "../../../packages/test/src/index.ts";

declare const process: { exit(code: number): never };

test("crashes the worker", () => {
  process.exit(7);
});

test("runs after the crash", () => {});
