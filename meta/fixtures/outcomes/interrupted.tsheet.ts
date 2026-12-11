import { test } from "../../../packages/test/src/index.ts";

test("waits for interrupt", async () => {
  await new Promise((resolve) => setTimeout(resolve, 30_000));
});
