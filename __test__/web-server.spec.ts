import { createRequire } from "node:module";
import { createServer } from "node:net";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";

const require = createRequire(import.meta.url);
const { startWebServer } = require(join(__dirname, "..", "cli", "web-server.js")) as {
  startWebServer: (
    server: Record<string, unknown>,
    cwd?: string,
  ) => Promise<{ stop: () => Promise<void> }>;
};

const stops: Array<() => Promise<void>> = [];

afterEach(async () => {
  for (const stop of stops.splice(0)) await stop();
});

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (typeof address === "string" || address === null) {
        reject(new Error("cannot allocate a port"));
        return;
      }
      const { port } = address;
      server.close(() => resolve(port));
    });
  });
}

async function closed(url: string): Promise<boolean> {
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      await fetch(url);
    } catch {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return false;
}

describe("webServer", () => {
  it("starts a server, waits for it, and stops it", async () => {
    const port = await freePort();
    const server = await startWebServer({
      command: `node -e "require('http').createServer((q,s)=>s.end('ok')).listen(${port},'127.0.0.1')"`,
      url: `http://127.0.0.1:${port}`,
      timeout: 10_000,
    });
    stops.push(server.stop);

    const response = await fetch(`http://127.0.0.1:${port}`);
    expect(await response.text()).toBe("ok");

    await server.stop();
    expect(await closed(`http://127.0.0.1:${port}`)).toBe(true);
  });

  it("reuses an already answering server when allowed", async () => {
    const port = await freePort();
    const existing = await startWebServer({
      command: `node -e "require('http').createServer((q,s)=>s.end('ok')).listen(${port},'127.0.0.1')"`,
      url: `http://127.0.0.1:${port}`,
      timeout: 10_000,
    });
    stops.push(existing.stop);

    const reused = await startWebServer({
      command: "exit 1",
      url: `http://127.0.0.1:${port}`,
      reuseExistingServer: true,
    });
    await reused.stop();

    const response = await fetch(`http://127.0.0.1:${port}`);
    expect(await response.text()).toBe("ok");
  });

  it("reports captured output when the command exits", async () => {
    const port = await freePort();
    await expect(
      startWebServer({
        command: "echo nothing-to-see && exit 3",
        url: `http://127.0.0.1:${port}`,
        timeout: 5_000,
      }),
    ).rejects.toThrow(/nothing-to-see/);
  });

  it("fails with the command output when the url never answers", async () => {
    const port = await freePort();
    await expect(
      startWebServer({
        command: "echo still-starting && sleep 30",
        url: `http://127.0.0.1:${port}`,
        timeout: 300,
      }),
    ).rejects.toThrow(/still-starting/);
  });
});
