/**
 * A framed transport over a dedicated socket. Control frames never share
 * stdout or stderr with user output.
 */

import type { Socket } from "node:net";
import { FrameDecoder, ProtocolError, encodeFrame, type Frame } from "./protocol.ts";

export interface FrameTransport {
  read: () => Promise<Frame>;
  write: (frame: Frame) => Promise<void>;
  close: () => void;
}

interface Waiter {
  resolve: (frame: Frame) => void;
  reject: (error: Error) => void;
}

export class SocketFrameChannel implements FrameTransport {
  private readonly decoder = new FrameDecoder();
  private readonly queue: Frame[] = [];
  private readonly waiters: Waiter[] = [];
  private readonly socket: Socket;
  private failure: Error | undefined;
  private closed = false;

  constructor(socket: Socket) {
    this.socket = socket;
    socket.on("data", (chunk: Buffer) => this.onData(chunk));
    socket.on("error", (error: Error) => this.fail(error));
    socket.on("close", () => this.fail(new ProtocolError("control channel closed")));
  }

  read(): Promise<Frame> {
    const queued = this.queue.shift();
    if (queued) return Promise.resolve(queued);
    if (this.failure) return Promise.reject(this.failure);
    return new Promise<Frame>((resolve, reject) => {
      this.waiters.push({ resolve, reject });
    });
  }

  write(frame: Frame): Promise<void> {
    if (this.closed || this.failure) {
      return Promise.reject(this.failure ?? new ProtocolError("control channel is closed"));
    }
    const bytes = encodeFrame(frame);
    return new Promise<void>((resolve, reject) => {
      this.socket.write(bytes, (error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    // Half-closing is not enough: a peer that waits for the worker's exit
    // (the Rust supervisor does) never sends its own FIN, so the socket would
    // keep the event loop alive. Unref lets the process exit once the buffered
    // frames are flushed and nothing else is pending.
    this.socket.end();
    this.socket.unref();
  }

  destroy(): void {
    this.closed = true;
    this.socket.destroy();
  }

  private onData(chunk: Buffer): void {
    let frames: Frame[];
    try {
      frames = this.decoder.push(chunk);
    } catch (error) {
      this.fail(error instanceof Error ? error : new ProtocolError(String(error)));
      return;
    }

    for (const frame of frames) {
      const waiter = this.waiters.shift();
      if (waiter) waiter.resolve(frame);
      else this.queue.push(frame);
    }
  }

  private fail(error: Error): void {
    if (this.failure) return;
    this.failure = error;
    while (this.waiters.length > 0) {
      this.waiters.shift()?.reject(error);
    }
  }
}
