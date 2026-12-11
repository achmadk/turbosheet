import { test } from "../../../packages/test/src/index.ts";

const greeting = "hello";

test("closes over value", () => {
  if (greeting !== "hello") throw new Error("closure lost");
});
