import { answer, increment } from "./helper.ts";
import { test } from "@turbosheet/test";

const state = { count: 0 };

test("static import is callable", () => {
  if (answer !== 42) throw new Error(`unexpected answer ${String(answer)}`);
  increment(state);
  if (state.count !== 1) throw new Error(`unexpected count ${state.count}`);
});
