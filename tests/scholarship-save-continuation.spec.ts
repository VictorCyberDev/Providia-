import { expect, test } from "@playwright/test";
import { getOpportunities } from "../src/data";
import { SCHOLARSHIP_SAVE_INTENT_KEY, SCHOLARSHIP_SAVE_INTENT_MS } from "../src/lib/scholarship-save-intent";
import { seed } from "./helpers";

test("a pending signup save can be resumed, but does not auto-save", async ({ page }) => {
  await seed(page, "chidera");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("pv:state:v2") ?? "{}").saved as string[]);
  const item = getOpportunities().find((o) => o.trust !== "warning" && !saved.includes(o.slug));
  expect(item).toBeDefined();
  await page.evaluate(({ key, slug, ttl }) => sessionStorage.setItem(key, JSON.stringify({
    slug, fromSignup: true, expiresAt: Date.now() + ttl,
  })), { key: SCHOLARSHIP_SAVE_INTENT_KEY, slug: item!.slug, ttl: SCHOLARSHIP_SAVE_INTENT_MS });
  await page.goto("/app");
  const notice = page.getByRole("complementary", { name: "Scholarship you were viewing" });
  await expect(notice).toBeVisible();
  await notice.getByRole("link", { name: "Return to scholarship" }).click();
  await expect(page).toHaveURL(new RegExp("/app/s/" + item!.slug + "$"));
  await expect(page.getByRole("button", { name: /^Save(?: for later)?$/ }).first()).toBeVisible();
  await page.getByRole("button", { name: /^Save(?: for later)?$/ }).first().click();
  await expect(page.getByRole("button", { name: /^Saved(?: — tap to remove)?$/ }).first()).toBeVisible();
  expect(await page.evaluate((key) => sessionStorage.getItem(key), SCHOLARSHIP_SAVE_INTENT_KEY)).toBeNull();
});

test("a same-tab save intent survives eligible post-auth onboarding without bypassing it", async ({ page }) => {
  await seed(page, "chidera");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("pv:state:v2") ?? "{}").saved as string[]);
  const item = getOpportunities().find((o) => o.trust !== "warning" && !saved.includes(o.slug));
  expect(item).toBeDefined();
  await page.evaluate(({ key, slug, ttl }) => {
    const state = JSON.parse(localStorage.getItem("pv:state:v2") ?? "{}");
    state.profile.onboarded = false;
    state.profile.onboardingStep = 0;
    localStorage.setItem("pv:state:v2", JSON.stringify(state));
    localStorage.removeItem("pv_onboarding_intent");
    sessionStorage.setItem(key, JSON.stringify({
      slug, fromSignup: true, expiresAt: Date.now() + ttl,
    }));
  }, { key: SCHOLARSHIP_SAVE_INTENT_KEY, slug: item!.slug, ttl: SCHOLARSHIP_SAVE_INTENT_MS });
  await page.goto("/app");
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByRole("complementary", { name: "Scholarship you were viewing" })).toHaveCount(0);
  await page.getByRole("button", { name: /Find the right opportunities/ }).click();
  await page.getByRole("button", { name: "You can finish this later" }).click();
  await expect(page).toHaveURL(/\/app\/explore$/);
  await expect(page.getByRole("complementary", { name: "Scholarship you were viewing" }).getByRole("link", { name: "Return to scholarship" })).toHaveAttribute("href", "/app/s/" + item!.slug);
  expect(await page.evaluate((slug) => JSON.parse(localStorage.getItem("pv:state:v2") ?? "{}").saved.includes(slug), item!.slug)).toBe(false);
});
