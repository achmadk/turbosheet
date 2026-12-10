import { test } from "@turbosheet/test";

const awaited = await Promise.resolve(41);

test("top-level await value is available", () => {
  if (awaited !== 41) throw new Error(`unexpected awaited value ${awaited}`);
});
