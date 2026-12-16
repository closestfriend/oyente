import { test, expect } from "@playwright/test";
test("workspace names the real execution requirement", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Oyente", { exact: true })).toBeVisible();
  await expect(page.getByText(/No invented responses/)).toBeVisible();
});
