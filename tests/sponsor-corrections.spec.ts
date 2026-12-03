import { expect, test } from "@playwright/test";

const anfi = "/opportunities/all-nations-fellowship-international-scholarship";
const tka = "/opportunities/tka-solid-foundations-2027-nigerian-scholarship";

test.use({ javaScriptEnabled: false });

test("ANFI retains its self-canonical article and official route with corrected public facts", async ({ page, baseURL }) => {
  expect((await page.goto(anfi))?.status()).toBe(200);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new URL(anfi, baseURL).href);
  await expect(page.getByRole("main").getByText("Funding details not confirmed")).toBeVisible();
  await expect(page.getByRole("main").getByText(/select Apply NOW/)).toBeVisible();
  await expect(page.getByRole("main").getByText(/describes help with school fees/)).toBeVisible();
  await expect(page.getByRole("main").getByText(/referees get a form by email/)).toBeVisible();
  await expect(page.getByRole("main").getByText(/listed email is for questions/)).toBeVisible();
  await expect(page.getByRole("main").getByText(/15 January 2027/).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "View official provider page" }).first()).toHaveAttribute("href", "https://www.allnationsfi.com/scholarship/");
  await expect(page.getByRole("main")).not.toContainText(/living expenses|@gmail\.com|across Africa|full ride/i);
});

test("the sponsor-closed TKA cycle is neither available as an open listing nor present in the sitemap", async ({ page, request }) => {
  const res = await page.goto(tka);
  expect(res?.status()).toBe(404);
  const urls = await request.get("/sitemap.xml");
  expect(urls.ok()).toBe(true);
  expect(await urls.text()).not.toContain(tka);
});
