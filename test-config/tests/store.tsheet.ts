import { test } from "@turbosheet/test";
import { StorePage } from "../store-page";

test("a decorated page object adds an item to the cart", async ({ page }) => {
  const store = new StorePage(page);
  await store.goto();
  await store.addToCart();
  await store.expectInCart("Added Xbox controller to cart");
});
