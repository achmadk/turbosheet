import { expect, test } from "../../../packages/test/src/index.ts";

interface Page {
  goto: (url: string) => Promise<void>;
  locator: (selector: string) => Promise<unknown>;
}

test("passes a web-first assertion on a real locator", async ({ page }) => {
  const browserPage = page as Page;
  await browserPage.goto("data:text/html,<h1 id=title>receipt</h1>");
  await expect(await browserPage.locator("#title")).toHaveText("receipt");
});

test("fails a web-first assertion after the timeout", async ({ page }) => {
  const browserPage = page as Page;
  await browserPage.goto("data:text/html,<h1 id=title>receipt</h1>");
  await expect(await browserPage.locator("#title")).toHaveText("invoice", { timeout: 500 });
});
