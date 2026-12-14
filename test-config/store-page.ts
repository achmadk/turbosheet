import { expect, test } from "@turbosheet/test";

function boxedStep(target: Function, context: ClassMethodDecoratorContext) {
  return function replacement(this: unknown, ...args: unknown[]) {
    return test.step(`${this.constructor.name}.${String(context.name)}`, () =>
      target.call(this, ...args));
  };
}

export class StorePage {
  constructor(private readonly page: any) {}

  async goto() {
    await this.page.goto("/store");
  }

  @boxedStep
  async addToCart() {
    await this.page.getByRole("button", { name: "Buy Now" }).click();
  }

  @boxedStep
  async expectInCart(item: string) {
    await expect(this.page.getByText(item)).toBeVisible();
  }
}
