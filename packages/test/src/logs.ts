/**
 * Capture user output without touching the control channel.
 *
 * The worker writes frames to its socket; user console and stderr output is
 * captured here and attributed to the active test. A reentrancy guard prevents
 * `console.log` from being reported twice by the patched stdout writer.
 */

import { format } from "node:util";
import type { LogEntry, LogSource } from "./protocol.ts";

export interface LogCapture {
  entries: LogEntry[];
  restore: () => void;
}

export function captureLogs(onLog: (source: LogSource, message: string) => void): LogCapture {
  const entries: LogEntry[] = [];
  const originalStdout = process.stdout.write;
  const originalStderr = process.stderr.write;
  const originalConsole = {
    log: console.log,
    info: console.info,
    warn: console.warn,
    error: console.error,
    debug: console.debug,
  };

  let inConsole = false;

  const emit = (source: LogSource, value: string): void => {
    for (const line of value.split(/\r?\n/)) {
      if (line.length === 0) continue;
      entries.push({ source, message: line });
      try {
        onLog(source, line);
      } catch {
        // A logging failure must never change the test outcome.
      }
    }
  };

  const consoleMethod = (name: keyof typeof originalConsole) => {
    return (...args: unknown[]) => {
      inConsole = true;
      try {
        emit("console", format(...args));
        originalConsole[name].apply(console, args);
      } finally {
        inConsole = false;
      }
    };
  };

  console.log = consoleMethod("log");
  console.info = consoleMethod("info");
  console.warn = consoleMethod("warn");
  console.error = consoleMethod("error");
  console.debug = consoleMethod("debug");

  process.stdout.write = ((chunk: unknown, encoding?: unknown, callback?: unknown) => {
    if (!inConsole) emit("stdout", String(chunk));
    return originalStdout.call(
      process.stdout,
      chunk as never,
      encoding as never,
      callback as never,
    );
  }) as typeof process.stdout.write;

  process.stderr.write = ((chunk: unknown, encoding?: unknown, callback?: unknown) => {
    if (!inConsole) emit("stderr", String(chunk));
    return originalStderr.call(
      process.stderr,
      chunk as never,
      encoding as never,
      callback as never,
    );
  }) as typeof process.stderr.write;

  let restored = false;
  return {
    entries,
    restore: () => {
      if (restored) return;
      restored = true;
      console.log = originalConsole.log;
      console.info = originalConsole.info;
      console.warn = originalConsole.warn;
      console.error = originalConsole.error;
      console.debug = originalConsole.debug;
      process.stdout.write = originalStdout as typeof process.stdout.write;
      process.stderr.write = originalStderr as typeof process.stderr.write;
    },
  };
}
