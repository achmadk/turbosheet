import { describe, expect, it } from "vite-plus/test";
import { captureLogs } from "../src/logs.ts";
import type { LogEntry } from "../src/protocol.ts";

describe("log capture", () => {
  it("captures console output and restores the originals", () => {
    const entries: LogEntry[] = [];
    const original = console.log;
    const capture = captureLogs((source, message) => entries.push({ source, message }));

    console.log("hello");
    console.info("info");
    console.warn("warn");
    console.error("error");
    capture.restore();

    expect(console.log).toBe(original);
    expect(entries).toEqual([
      { source: "console", message: "hello" },
      { source: "console", message: "info" },
      { source: "console", message: "warn" },
      { source: "console", message: "error" },
    ]);
  });

  it("captures direct stderr writes without double-reporting console output", () => {
    const entries: LogEntry[] = [];
    const capture = captureLogs((source, message) => entries.push({ source, message }));

    console.log("through console");
    process.stderr.write("through stderr\n");
    capture.restore();

    expect(entries).toEqual([
      { source: "console", message: "through console" },
      { source: "stderr", message: "through stderr" },
    ]);
  });

  it("splits multi-line output into attributed lines", () => {
    const entries: LogEntry[] = [];
    const capture = captureLogs((source, message) => entries.push({ source, message }));

    console.log("one\ntwo\n");
    capture.restore();

    expect(entries.map((entry) => entry.message)).toEqual(["one", "two"]);
  });
});
