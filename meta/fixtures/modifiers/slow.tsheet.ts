import { test } from "../../../packages/test/src/index.ts";

test.slow("slow passes", async () => {
  await new Promise((resolve) => setTimeout(resolve, 400));
});
