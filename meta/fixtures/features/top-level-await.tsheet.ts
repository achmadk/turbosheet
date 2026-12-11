import { test } from "../../../packages/test/src/index.ts";

const value = await Promise.resolve(41);

test("awaits at top level", () => {
  if (value + 1 !== 42) throw new Error("top level await failed");
});
