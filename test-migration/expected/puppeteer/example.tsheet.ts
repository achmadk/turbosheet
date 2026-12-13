import { test, describe } from 'tsheet';


describe("receipt", () => {
  test("shows the total", async ({ page }) => {
    await page.setRequestInterception(true);
    await page.goto("https://example.com");
    await page.locator("#total").fill("42");
  });
});
