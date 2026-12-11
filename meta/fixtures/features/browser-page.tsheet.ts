import { test } from "../../../packages/test/src/index.ts";

interface Page {
  goto: (url: string) => Promise<void>;
  content: () => Promise<string>;
  evaluate: (js: string) => Promise<string>;
  locator: (selector: string) => Promise<{ click: () => Promise<void> }>;
}

test("navigates a real page", async ({ page }) => {
  const browserPage = page as Page;
  await browserPage.goto("data:text/html,<h1>meta</h1>");
  const html = await browserPage.content();
  if (!html.includes("meta")) throw new Error("page did not load the data url");
});

test("gets a fresh page", async ({ page }) => {
  const browserPage = page as Page;
  const title = await browserPage.evaluate("document.title");
  if (title !== "") throw new Error(`expected a fresh page, got title ${title}`);
});

test("waits for actionability on the event", async ({ page }) => {
  const browserPage = page as Page;
  await browserPage.goto("data:text/html,<div id=root></div>");
  await browserPage.evaluate(`
    setTimeout(() => {
      const button = document.createElement("button");
      button.id = "late";
      button.textContent = "go";
      button.onclick = () => { document.title = "clicked"; };
      document.getElementById("root").appendChild(button);
    }, 50);
    "scheduled"
  `);
  const locator = await browserPage.locator("#late");
  await locator.click();
  const title = await browserPage.evaluate("document.title");
  if (title !== "clicked") throw new Error(`expected clicked, got ${title}`);
});
