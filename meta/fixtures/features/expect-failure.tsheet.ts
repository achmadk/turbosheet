import { expect, test } from "../../../packages/test/src/index.ts";

test("fails a value assertion inside a step", async () => {
  await test.step("check the receipt", async () => {
    expect("actual receipt").toBe("expected receipt");
  });
});
