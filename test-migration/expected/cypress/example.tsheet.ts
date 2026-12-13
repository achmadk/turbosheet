import { test, describe } from 'tsheet';
describe("receipt", () => {
  test("shows the total", async ({ page }) => {
    cy.intercept("GET", "/api/total", { total: 42 });
    await page.goto("https://example.com");
    await page.locator("#total").fill("42");
  });
});
