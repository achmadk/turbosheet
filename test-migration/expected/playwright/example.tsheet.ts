import { test, expect, describe, beforeEach } from 'tsheet';

describe("receipt", () => {
  beforeEach(async ({ page }) => {
    await page.goto("https://example.com");
  });

  test("shows the total", async ({ page }) => {
    await page.route("**/api/**", (route) => route.continue());
    await page.locator("#total").fill("42");
    await expect(page.locator("#total")).toHaveText("42");
    await expect(page.locator("#receipt")).toHaveAttribute("data-state", "ready");
  });
});
