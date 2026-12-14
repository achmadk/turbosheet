const { spawn, spawnSync } = require("child_process");

const MAX_OUTPUT = 10_000;

/** Start a webServer and resolve once its url answers; returns a stop function. */
async function startWebServer(server, cwd) {
  const reuse = server.reuseExistingServer ?? !process.env.CI;
  if (reuse && (await responds(server.url))) {
    console.log(`webServer: reusing ${server.url}`);
    return { stop: async () => {} };
  }

  const child = spawn(server.command, {
    cwd,
    shell: true,
    detached: process.platform !== "win32",
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, ...server.env },
  });

  let output = "";
  const collect = (chunk) => {
    output = (output + chunk).slice(-MAX_OUTPUT);
  };
  child.stdout.on("data", collect);
  child.stderr.on("data", collect);

  let exited = false;
  child.once("exit", () => {
    exited = true;
  });

  const timeout = server.timeout ?? 60_000;
  const deadline = Date.now() + timeout;
  while (!(await responds(server.url))) {
    if (exited) {
      throw new Error(`webServer exited before ${server.url} was ready\n${output}`);
    }
    if (Date.now() > deadline) {
      stopChild(child);
      throw new Error(`webServer did not answer ${server.url} within ${timeout}ms\n${output}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  const stop = async () => {
    stopChild(child);
  };
  process.once("exit", () => stopChild(child));
  return { stop };
}

function stopChild(child) {
  if (child.exitCode !== null) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    return;
  }
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    try {
      child.kill("SIGTERM");
    } catch {}
  }
}

async function responds(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(1000) });
    return response.status < 500;
  } catch {
    return false;
  }
}

module.exports = { startWebServer };
