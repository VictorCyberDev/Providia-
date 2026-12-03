import { expect, test } from "@playwright/test";

test("campus pilot remains hidden by default or lets a configured visitor inquire without paying", async ({ page }) => {
  const on = process.env.INSTITUTION_PILOT_INTAKE_ENABLED === "1" && !!process.env.NEXT_PUBLIC_CONTACT_DOMAIN;
  const hub = await page.goto("/partners");
  expect(hub?.ok()).toBe(true);
  const link = page.getByRole("link", { name: "Discuss a small cohort pilot" });
  if (!on) {
    await expect(link).toHaveCount(0);
    const direct = await page.goto("/partners/cohort-pilot");
    expect(direct?.status()).toBe(404);
    return;
  }
  await link.click();
  await expect(page).toHaveURL(/\/partners\/cohort-pilot$/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.getByText(/No attendee roster, student documents/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Contact Providia about a cohort pilot" })).toHaveAttribute("href", "/contact");
  await expect(page.getByText(/No payment or commitment is required/)).toBeVisible();
  await page.getByRole("link", { name: "Contact Providia about a cohort pilot" }).click();
  await expect(page).toHaveURL(/\/contact$/);
  await expect(page.getByRole("heading", { name: "Press and partnerships" })).toBeVisible();
  await expect(page.getByRole("link", { name: `legal@${process.env.NEXT_PUBLIC_CONTACT_DOMAIN}` })).toHaveAttribute("href", `mailto:legal@${process.env.NEXT_PUBLIC_CONTACT_DOMAIN}`);
});
