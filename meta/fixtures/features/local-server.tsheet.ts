import { test } from "../../../packages/test/src/index.ts";
import { createServer } from "node:http";

test("fetches a local server", async () => {
  const server = createServer((_request, response) => {
    response.end("local");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    if (typeof address !== "object" || address === null) {
      throw new Error("server has no address");
    }
    const response = await fetch(`http://127.0.0.1:${address.port}/`);
    if ((await response.text()) !== "local") throw new Error("local server failed");
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
