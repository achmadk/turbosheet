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

async function defaultBrowserFactory(): Promise<BrowserLike> {
  // The root native package is resolved from the installed workspace at
  // runtime; it is not a dependency of this worker package.
  // @ts-expect-error -- self-reference to the root native package
  const module = (await import("turbosheet")) as unknown as {
    launch?: (options: { headless: boolean }) => Promise<BrowserLike>;
    default?: { launch?: (options: { headless: boolean }) => Promise<BrowserLike> };
  };
  const launch = module.launch ?? module.default?.launch;
  if (typeof launch !== "function") {
    throw new Error("the turbosheet package does not export launch()");
  }
  return launch({ headless: true });
}
