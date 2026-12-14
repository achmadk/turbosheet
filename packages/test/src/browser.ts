/**
 * The browser adapter used by the default `browser`, `context`, and `page`
 * fixtures. The real adapter lazily imports the TurboSheet N-API package; tests
 * inject a fake factory so isolation can be verified without a browser binary.
 */

export interface PageLike {
  [key: string]: unknown;
}

export interface ContextOptions {
  viewport?: { width: number; height: number };
  userAgent?: string;
  locale?: string;
  colorScheme?: string;
  timezoneId?: string;
  deviceScaleFactor?: number;
}

export interface UseOptions {
  browser?: string;
  viewport?: { width: number; height: number };
  device?: string;
  userAgent?: string;
  locale?: string;
  colorScheme?: string;
  timezone?: string;
  baseURL?: string;
}

export interface ContextLike {
  newPage: () => Promise<PageLike>;
  close: () => Promise<void>;
  [key: string]: unknown;
}

export interface BrowserLike {
  newContext: (options?: ContextOptions) => Promise<ContextLike>;
  close: () => Promise<void>;
  [key: string]: unknown;
}

/** Read the `use` object the CLI passed to this worker. */
export function useOptions(): UseOptions {
  const raw = process.env.TURBOSHEET_USE;
  if (!raw) return {};
  try {
    return JSON.parse(raw) as UseOptions;
  } catch {
    throw new Error(`TURBOSHEET_USE is not valid JSON: ${raw}`);
  }
}

/** Map `use` onto the native context options. */
export function contextOptionsFromUse(use: UseOptions): ContextOptions {
  const options: ContextOptions = {};
  if (use.viewport) options.viewport = use.viewport;
  if (use.userAgent) options.userAgent = use.userAgent;
  if (use.locale) options.locale = use.locale;
  if (use.colorScheme) options.colorScheme = use.colorScheme;
  if (use.timezone) options.timezoneId = use.timezone;
  const deviceScaleFactor = (use as UseOptions & { deviceScaleFactor?: number }).deviceScaleFactor;
  if (deviceScaleFactor !== undefined) options.deviceScaleFactor = deviceScaleFactor;
  return options;
}

/** Resolve relative `page.goto` paths against the configured baseURL and add
 * the Playwright-era helpers the migrated suites reach for. */
export function withBaseUrl<T extends PageLike>(page: T, baseURL?: string): T {
  let clockNow: number | undefined;
  return new Proxy(page, {
    get(target, property) {
      if (property === "goto") {
        return (url: string, options?: unknown) =>
          (target.goto as (url: string, options?: unknown) => Promise<unknown>)(
            baseURL ? resolveUrl(url, baseURL) : url,
            options,
          );
      }
      if (property === "route") {
        return (pattern: unknown, handler: (route: unknown) => unknown) =>
          (
            target.route as (
              pattern: unknown,
              handler: (route: unknown) => unknown,
            ) => Promise<void>
          )(pattern, (...args: unknown[]) =>
            handler(
              wrapRoute(
                target as unknown as RouteHost,
                args.find((arg) => typeof arg === "number") as number,
              ),
            ),
          );
      }
      if (property === "routeFromHAR") {
        return (path: string, options?: { url?: string }) =>
          routeFromHAR(target, path, options?.url);
      }
      if (
        property === "getByText" ||
        property === "getByLabel" ||
        property === "getByPlaceholder"
      ) {
        return (text: string, options?: unknown) =>
          (target[property] as (text: string, exact?: boolean) => unknown)(
            text,
            optionExact(options),
          );
      }
      if (property === "getByRole") {
        return (role: string, options?: unknown) =>
          (target.getByRole as (role: string, name?: string) => unknown)(role, optionName(options));
      }
      if (property === "getByTestId") {
        return (id: string) => (target.getByTestId as (id: string) => unknown)(id);
      }
      if (property === "clock") {
        const host = target as unknown as ClockHost;
        return {
          setFixedTime: async (time: unknown) => {
            clockNow = toMillis(time);
            await host.addInitScript(fixedTimeScript(clockNow));
          },
          install: async (options?: { time?: unknown }) => {
            clockNow = toMillis(options?.time === undefined ? new Date() : options.time);
            await host.addInitScript(fakeClockScript(clockNow));
          },
          pauseAt: async (time: unknown) => {
            const wanted = toMillis(time);
            const base = clockNow ?? Date.now();
            await host.evaluate(`window.__tsheetClock.fastForward(${Math.max(0, wanted - base)})`);
            clockNow = wanted;
          },
          fastForward: async (ticks: unknown) => {
            const ms = parseTicks(ticks);
            await host.evaluate(`window.__tsheetClock.fastForward(${ms})`);
            clockNow = (clockNow ?? Date.now()) + ms;
          },
        };
      }
      const value = (target as Record<PropertyKey, unknown>)[property];
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

function optionExact(options: unknown): boolean | undefined {
  if (typeof options === "boolean") return options;
  if (options && typeof options === "object" && "exact" in options) {
    return Boolean((options as { exact?: unknown }).exact);
  }
  return undefined;
}

function optionName(options: unknown): string | undefined {
  if (typeof options === "string") return options;
  if (options && typeof options === "object" && "name" in options) {
    const name = (options as { name?: unknown }).name;
    return typeof name === "string" ? name : undefined;
  }
  return undefined;
}

type ClockHost = {
  addInitScript: (script: string) => Promise<void>;
  evaluate: (js: string) => Promise<unknown>;
};

function fixedTimeScript(timeMs: number): string {
  return `(() => {
  const RealDate = Date;
  class FakeDate extends RealDate {
    constructor(...args) { if (args.length === 0) super(${timeMs}); else super(...args); }
    static now() { return ${timeMs}; }
  }
  FakeDate.parse = RealDate.parse;
  FakeDate.UTC = RealDate.UTC;
  window.Date = FakeDate;
})();`;
}

function fakeClockScript(timeMs: number): string {
  return `(() => {
  const RealDate = Date;
  let now = ${timeMs};
  class FakeDate extends RealDate {
    constructor(...args) { if (args.length === 0) super(now); else super(...args); }
    static now() { return now; }
  }
  FakeDate.parse = RealDate.parse;
  FakeDate.UTC = RealDate.UTC;
  window.Date = FakeDate;
  const timers = new Map();
  let nextId = 1;
  const add = (fn, delay, args, interval) => {
    const id = nextId++;
    timers.set(id, { time: now + Math.max(0, Number(delay) || 0), fn, args, interval });
    return id;
  };
  window.setTimeout = (fn, delay, ...args) => add(fn, delay, args, 0);
  window.setInterval = (fn, delay, ...args) => add(fn, delay, args, Math.max(1, Number(delay) || 1));
  window.clearTimeout = window.clearInterval = (id) => { timers.delete(id); };
  window.__tsheetClock = {
    fastForward(ms) {
      const target = now + ms;
      for (;;) {
        let dueId;
        let due;
        for (const [id, timer] of timers) {
          if (timer.time <= target && (!due || timer.time < due.time)) { dueId = id; due = timer; }
        }
        if (!due) break;
        timers.delete(dueId);
        now = due.time;
        try { due.fn(...due.args); } catch (error) { console.error(error); }
        if (due.interval) { due.time += due.interval; timers.set(dueId, due); }
      }
      now = target;
    },
  };
})();`;
}

function toMillis(time: unknown): number {
  if (time instanceof Date) return time.getTime();
  if (typeof time === "number") return time;
  const parsed = new Date(String(time));
  if (Number.isNaN(parsed.getTime())) throw new Error(`invalid clock time: ${String(time)}`);
  return parsed.getTime();
}

/** Parse Playwright tick strings: "30:00" (mm:ss) or "01:00:00" (hh:mm:ss). */
function parseTicks(ticks: unknown): number {
  if (typeof ticks === "number") return ticks;
  const parts = String(ticks)
    .split(":")
    .map((part) => Number(part));
  if (parts.some((part) => !Number.isFinite(part))) {
    throw new Error(`invalid clock duration: ${String(ticks)}`);
  }
  return parts.reduce((total, part) => total * 60 + part, 0) * 1000;
}

type NativeRequest = {
  url: string;
  method: string;
  headers: Record<string, string>;
  postData?: number[] | null;
};

type RouteHost = {
  routeRequest: (routeId: number) => NativeRequest;
  routeFulfill: (routeId: number, options: Record<string, unknown>) => unknown;
  routeContinue: (routeId: number, options?: unknown) => unknown;
  routeAbort: (routeId: number) => unknown;
};

/** Translate Playwright's `{ json }` / `{ response }` options and add `fetch()`. */
function wrapRoute(page: RouteHost, routeId: number): Record<string, unknown> {
  const request = () => {
    const native = page.routeRequest(routeId);
    return {
      url: () => native.url,
      method: () => native.method,
      headers: () => native.headers,
      postData: () => (native.postData ? Buffer.from(native.postData).toString("utf8") : undefined),
    };
  };
  return {
    request,
    continue: (options?: unknown) => page.routeContinue(routeId, options),
    abort: () => page.routeAbort(routeId),
    async fetch() {
      const req = request();
      const body = req.postData();
      const response = await fetch(req.url(), {
        method: req.method(),
        headers: req.headers(),
        ...(body && req.method() !== "GET" ? { body } : {}),
      });
      const text = await response.text();
      const headers: Record<string, string> = {};
      response.headers.forEach((value, name) => {
        headers[name] = value;
      });
      return {
        status: () => response.status,
        headers: () => headers,
        text: async () => text,
        json: async () => JSON.parse(text),
      };
    },
    async fulfill(options: Record<string, unknown> = {}) {
      const out: Record<string, unknown> = {};
      if (options.status !== undefined) out.status = options.status;
      if (options.headers !== undefined) out.headers = options.headers;
      if (options.body !== undefined) out.body = options.body;
      if (options.json !== undefined) {
        out.body = JSON.stringify(options.json);
        out.headers = {
          ...(options.headers as Record<string, string> | undefined),
          "content-type": "application/json",
        };
      }
      if (options.response) {
        const response = options.response as {
          status?: () => number;
          headers?: () => Record<string, string>;
          text?: () => Promise<string>;
        };
        out.status ??= await Promise.resolve(response.status?.() ?? 200);
        out.headers ??= await Promise.resolve(response.headers?.() ?? {});
        out.body ??= await response.text?.();
      }
      await page.routeFulfill(routeId, out);
    },
  };
}

/** Replay a HAR file through the page's route handler. */
async function routeFromHAR(page: PageLike, harPath: string, urlPattern?: string): Promise<void> {
  const { readFileSync } = await import("node:fs");
  const { dirname, join, resolve } = await import("node:path");
  const harFile = resolve(process.cwd(), harPath);
  const har = JSON.parse(readFileSync(harFile, "utf8")) as {
    log?: {
      entries?: Array<{
        request?: { url?: string };
        response?: {
          status?: number;
          headers?: Array<{ name: string; value: string }>;
          content?: { text?: string; encoding?: string; mimeType?: string; _file?: string };
        };
      }>;
    };
  };
  const entries = har.log?.entries ?? [];
  for (const entry of entries) {
    const url = entry.request?.url;
    if (!url || (urlPattern && !new RegExp(globToRegExp(urlPattern)).test(url))) continue;
    const response = entry.response ?? {};
    const headers: Record<string, string> = {};
    for (const header of response.headers ?? []) headers[header.name] = header.value;
    let body = response.content?.text ?? "";
    if (response.content?.encoding === "base64") body = Buffer.from(body, "base64").toString();
    // Playwright HARs may store the body in a sibling file instead of inline.
    if (!body && response.content?._file) {
      body = readFileSync(join(dirname(harFile), response.content._file)).toString("utf8");
    }
    await (
      page.route as (pattern: string, handler: (route: unknown) => unknown) => Promise<unknown>
    )(url, (...args: unknown[]) =>
      (
        wrapRoute(
          page as unknown as RouteHost,
          args.find((arg) => typeof arg === "number") as number,
        ).fulfill as (options: unknown) => Promise<unknown>
      )({
        status: response.status ?? 200,
        headers,
        body,
      }),
    );
  }
}

function globToRegExp(pattern: string): string {
  return `^${pattern
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*")}$`;
}

function resolveUrl(url: string, baseURL: string): string {
  try {
    return new URL(url, baseURL).href;
  } catch {
    return url;
  }
}

import { createRequire } from "node:module";

export type BrowserFactory = () => Promise<BrowserLike>;

let factory: BrowserFactory = defaultBrowserFactory;

export function setBrowserFactory(next: BrowserFactory): void {
  factory = next;
}

export function resetBrowserFactory(): void {
  factory = defaultBrowserFactory;
}

export function createBrowser(): Promise<BrowserLike> {
  return factory();
}

interface NativeModule {
  launch?: (options: { headless: boolean }) => Promise<BrowserLike>;
  default?: { launch?: (options: { headless: boolean }) => Promise<BrowserLike> };
}

async function defaultBrowserFactory(): Promise<BrowserLike> {
  // The root native package is resolved from the installed workspace.
  const module = await loadNative();

  const launch = module.launch ?? module.default?.launch;
  if (typeof launch !== "function") {
    throw new Error("the turbosheet package does not export launch()");
  }
  return launch({ headless: true });
}

async function loadNative(): Promise<NativeModule> {
  try {
    return (await import("turbosheet")) as unknown as NativeModule;
  } catch (error) {
    // shortcut: resolve the repo root when turbosheet is not linked into node_modules; drop after publishing.
    if ((error as { code?: string }).code !== "ERR_MODULE_NOT_FOUND") throw error;
    const require = createRequire(import.meta.url);
    return require("../../../index.js") as NativeModule;
  }
}
