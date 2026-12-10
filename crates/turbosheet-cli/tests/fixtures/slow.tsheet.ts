import { test } from "../../../../packages/test/src/index.ts";

test("waits long enough to be interrupted", async () => {
  await new Promise((resolve) => setTimeout(resolve, 30_000));
});

test("must not start after the interrupt", () => {});
