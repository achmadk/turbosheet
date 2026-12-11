import { test } from "../../../packages/test/src/index.ts";

const events: string[] = [];

test("first", () => {
  events.push("first");
});

test("second", () => {
  events.push("second");
  if (events.join(",") !== "first,second") {
    throw new Error(`unexpected order: ${events.join(",")}`);
  }
});
