import { test } from "../../../packages/test/src/index.ts";

test("fetches a data url", async () => {
  const response = await fetch("data:text/plain,hello");
  if ((await response.text()) !== "hello") throw new Error("data url failed");
});
