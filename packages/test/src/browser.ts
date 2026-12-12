/**
 * The browser adapter used by the default `browser`, `context`, and `page`
 * fixtures. The real adapter lazily imports the TurboSheet N-API package; tests
 * inject a fake factory so isolation can be verified without a browser binary.
 */

export interface PageLike {
  [key: string]: unknown;
}

export interface ContextLike {
  newPage: () => Promise<PageLike>;
  close: () => Promise<void>;
  [key: string]: unknown;
}

export interface BrowserLike {
  newContext: () => Promise<ContextLike>;
  close: () => Promise<void>;
  [key: string]: unknown;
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
