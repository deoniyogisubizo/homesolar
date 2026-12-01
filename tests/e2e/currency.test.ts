import { expect, test } from "@playwright/test";

const PRODUCT = "/product/monocrystalline-solar-panel";

test.describe("storefront currency", () => {
  test("renders the stored RWF price and converts only when another currency is picked", async ({
    page,
  }) => {
    await page.goto(PRODUCT);

    const price = page.getByTestId("product-price").first();
    // The stored price is 299000 RWF; it must never be multiplied by a rate.
    await expect(price).toHaveText(/RWF\s*299,000/);

    // Open the currency selector and switch to USD.
    await page.getByRole("button", { name: /RWF — Rwandan Franc/ }).first().click();
    await page.getByRole("option").filter({ hasText: "US Dollar" }).click();
    // 299000 RWF converted at the live rate: the amount changes, the unit does not.
    await expect(price).toHaveText(/USD\s*[\d,.]+/);
    await expect(price).not.toHaveText(/RWF/);

    // Switching back restores the untouched store-currency amount.
    await page.getByRole("button", { name: /USD — US Dollar/ }).first().click();
    await page.getByRole("option").filter({ hasText: "Rwandan Franc" }).click();
    await expect(price).toHaveText(/RWF\s*299,000/);
  });
});
