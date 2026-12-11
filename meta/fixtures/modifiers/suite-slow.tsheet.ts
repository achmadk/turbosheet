import { describe, test } from "../../../packages/test/src/index.ts";

describe.slow("slow suite", () => {
  test("inside", async () => {
    await new Promise((resolve) => setTimeout(resolve, 200));
  });
});
