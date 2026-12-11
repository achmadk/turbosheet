import { test } from "../../../packages/test/src/index.ts";

test("awaits async work", async () => {
  await new Promise((resolve) => setTimeout(resolve, 10));
});
