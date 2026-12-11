import { test } from "../../../packages/test/src/index.ts";

test("waits", async () => {
  await new Promise((resolve) => setTimeout(resolve, 500));
});
