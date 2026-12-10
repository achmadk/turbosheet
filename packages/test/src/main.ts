/**
 * Worker process entry point. It connects to the orchestrator's control
 * channel, sends `hello`, and serves load/run/shutdown frames until the
 * orchestrator closes the channel.
 */

import { connect } from "node:net";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { SocketFrameChannel } from "./channel.ts";
import { WorkerSession } from "./worker.ts";

export async function main(): Promise<void> {
  const host = process.env.TURBOSHEET_CONTROL_HOST;
  const port = Number(process.env.TURBOSHEET_CONTROL_PORT);
  const token = process.env.TURBOSHEET_TOKEN;
  const runId = process.env.TURBOSHEET_RUN_ID;

  if (!host || !Number.isInteger(port) || port <= 0 || !token || !runId) {
    process.stderr.write(
      "turbosheet worker: TURBOSHEET_CONTROL_HOST, TURBOSHEET_CONTROL_PORT, " +
        "TURBOSHEET_TOKEN, and TURBOSHEET_RUN_ID are required\n",
    );
    process.exit(2);
  }

  const socket = connect({ host, port });
  const transport = new SocketFrameChannel(socket);

  socket.once("connect", () => {
    const session = new WorkerSession({
      transport,
      runId,
      token,
      protocolVersion: Number(process.env.TURBOSHEET_PROTOCOL_VERSION ?? 1),
    });
    void session
      .run()
      .then(() => {
        process.exit(0);
      })
      .catch((error: unknown) => {
        process.stderr.write(
          `turbosheet worker: ${error instanceof Error ? error.message : String(error)}\n`,
        );
        process.exit(1);
      });
  });

  socket.once("error", (error: Error) => {
    process.stderr.write(
      `turbosheet worker: cannot connect to control channel: ${error.message}\n`,
    );
    process.exit(1);
  });
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(resolve(entry)).href) {
  void main();
}
