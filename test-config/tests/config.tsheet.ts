import { expect, test } from "@turbosheet/test";

const use = JSON.parse(process.env.TURBOSHEET_USE ?? "{}") as {
  viewport?: { width: number };
  locale?: string;
  userAgent?: string;
  baseURL?: string;
};

test("project use reaches the worker", () => {
  expect(use.viewport?.width === 640 || use.viewport?.width === 1024).toBe(true);
  expect(use.userAgent === "tsheet-wide/1.0" || use.userAgent === undefined).toBe(true);
});

test("a relative navigation uses the configured baseURL", async ({ page }) => {
  await page.goto("/");
  expect(await page.url()).toBe("http://127.0.0.1:43197/");
});

test("the webServer answers before the tests run", async () => {
  const response = await fetch("http://127.0.0.1:43197");
  expect(response.status).toBe(200);
  expect(await response.text()).toBe("fixture server");
});
