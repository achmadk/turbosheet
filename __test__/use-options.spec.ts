import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  contextOptionsFromUse,
  resetBrowserFactory,
  setBrowserFactory,
  useOptions,
  withBaseUrl,
} from "../packages/test/src/browser";
import { FixtureRuntime } from "../packages/test/src/fixtures";

const originalUse = process.env.TURBOSHEET_USE;

afterEach(() => {
  resetBrowserFactory();
  if (originalUse === undefined) delete process.env.TURBOSHEET_USE;
  else process.env.TURBOSHEET_USE = originalUse;
});

describe("use options", () => {
  it("maps use onto context options", () => {
    expect(
      contextOptionsFromUse({
        viewport: { width: 640, height: 480 },
        userAgent: "agent",
        locale: "de-DE",
        colorScheme: "dark",
        timezone: "Europe/Berlin",
      }),
    ).toEqual({
      viewport: { width: 640, height: 480 },
      userAgent: "agent",
      locale: "de-DE",
      colorScheme: "dark",
      timezoneId: "Europe/Berlin",
    });
  });

  it("rejects invalid TURBOSHEET_USE JSON", () => {
    process.env.TURBOSHEET_USE = "{not json";
    expect(() => useOptions()).toThrow("TURBOSHEET_USE is not valid JSON");
  });

  it("rewrites only relative goto calls through baseURL", async () => {
    const calls: string[] = [];
    const page = {
      goto: async (url: string) => calls.push(url),
      title: async () => "kept",
    };
    const wrapped = withBaseUrl(page, "https://example.test/app/");

    await wrapped.goto("page");
    expect(calls).toEqual(["https://example.test/app/page"]);
    expect(await wrapped.title()).toBe("kept");
    expect(await page.title()).toBe("kept");
  });

  it("passes the worker use options to newContext and the page fixture", async () => {
    process.env.TURBOSHEET_USE = JSON.stringify({
      viewport: { width: 800, height: 600 },
      locale: "fr-FR",
      baseURL: "https://example.test",
    });

    const contexts: unknown[] = [];
    const goto: string[] = [];
    setBrowserFactory(async () => ({
      newContext: async (options) => {
        contexts.push(options);
        return {
          newPage: async () => ({ goto: async (url: string) => goto.push(url) }),
          close: async () => {},
        };
      },
      close: async () => {},
    }));

    const runtime = new FixtureRuntime();
    const fixtures = await runtime.createTest({});
    await (fixtures.values.page as { goto(url: string): Promise<void> }).goto("/path");

    expect(contexts).toEqual([{ viewport: { width: 800, height: 600 }, locale: "fr-FR" }]);
    expect(goto).toEqual(["https://example.test/path"]);
    await fixtures.teardown();
  });
});
