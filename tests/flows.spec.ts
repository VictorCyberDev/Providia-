import { expect, test, type Page } from "@playwright/test";
import { readStore, seed } from "./helpers";

/** Core user journeys (Phase 1 smoke): both sign-up paths, onboarding, opportunity → article, closed 404. */

async function freshSignedOut(page: Page) {
  await seed(page, "signedout");
  // The demo auth service keeps its own account list and code limits.
  await page.evaluate(() => {
    for (const k of Object.keys(localStorage)) if (k.startsWith("pv:auth:") || k === "pv:signup" || k === "pv:login:pending") localStorage.removeItem(k);
    sessionStorage.clear();
  });
}

async function ensureCountry(page: Page) {
  const change = page.getByTestId("country-change");
  await change.waitFor();
  if (/choose/i.test((await change.textContent()) ?? "")) {
    await change.click();
    await page.getByPlaceholder("Search countries").fill("Nigeria");
    await page.getByRole("button", { name: /^Nigeria/ }).first().click();
  }
}

async function finishOnboarding(page: Page) {
  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByTestId("onboarding-start").click();
  for (let i = 0; i < 20; i++) {
    if (await page.getByTestId("see-matches").isVisible().catch(() => false)) break;
    const level = page.getByRole("radio", { name: /Undergraduate/ }).first();
    if (await level.isVisible().catch(() => false)) {
      await level.check({ force: true }).catch(() => level.click());
    }
    const eng = page.getByRole("button", { name: "Engineering", exact: true });
    if (await eng.isVisible().catch(() => false)) {
      const pressed = await eng.getAttribute("aria-pressed");
      if (pressed !== "true") await eng.click();
    }
    const cont = page.getByTestId("step-continue");
    const later = page.getByTestId("step-later");
    if ((await cont.isVisible().catch(() => false)) && (await cont.isEnabled().catch(() => false)) && i < 3) await cont.click();
    else if (await later.isVisible().catch(() => false)) await later.click();
    else if (await page.getByTestId("upload-next").isVisible().catch(() => false)) await page.getByTestId("upload-next").click();
    else if (await cont.isVisible().catch(() => false)) await cont.click();
    await page.waitForTimeout(250);
  }
  await page.getByTestId("see-matches").click();
  await expect(page).toHaveURL(/\/app$/);
  const s = await readStore<{ profile: { onboarded: boolean } }>(page);
  expect(s.profile.onboarded).toBe(true);
}

test.describe("journeys", () => {
  test.describe.configure({ timeout: 120_000 });
  test("sign-up with email: details → checks → code 123456 → onboarding → home", async ({ page }) => {
    await freshSignedOut(page);
    await page.goto("/signup");
    await ensureCountry(page);
    await page.getByTestId("email-continue").click();
    await expect(page).toHaveURL(/\/signup\/email/);
    await page.getByLabel("Full name").fill("Amaka Test");
    await page.getByLabel("Email", { exact: true }).fill("amaka.test@example.com");
    await page.getByLabel("Phone number").fill("8035550199");
    await page.getByLabel("Password", { exact: true }).fill("river-lantern-copper-72");
    await page.getByTestId("details-continue").click();
    await expect(page).toHaveURL(/\/signup\/checks/);
    await page.getByRole("radio", { name: "Undergraduate" }).click();
    await page.getByLabel(/I am 18 or older/).check();
    await page.getByLabel(/I agree to the/).check();
    await page.getByTestId("create-account").click();
    await expect(page).toHaveURL(/\/verify/);
    await expect(page.getByText(/123456/).first()).toBeVisible(); // demo hint
    await page.getByLabel("Digit 1").fill("123456");
    await page.getByTestId("setup-profile").click();
    await finishOnboarding(page);
    const s = await readStore<{ user: { email: string; method: string; emailVerified: boolean } }>(page);
    expect(s.user.method).toBe("email");
    expect(s.user.emailVerified).toBe(true);
  });

  test("sign-up with Google: simulated chooser → finish profile → onboarding", async ({ page }) => {
    await freshSignedOut(page);
    await page.goto("/signup");
    await ensureCountry(page);
    await page.getByTestId("google-continue").click();
    await page.getByRole("button", { name: /Use another account/ }).click();
    await page.getByLabel("Name on the account").fill("Kofi Mensah");
    await page.getByLabel("Email").last().fill("kofi.mensah@example.com");
    await page.getByLabel("Email").last().press("Enter");
    await expect(page).toHaveURL(/\/signup\/google/, { timeout: 30_000 });
    await page.getByLabel("Phone number").fill("8035550177");
    await page.getByRole("radio", { name: "Undergraduate" }).click();
    await page.getByLabel(/I am 18 or older/).check();
    await page.getByLabel(/I agree to the/).check();
    await page.getByTestId("google-finish").click();
    await finishOnboarding(page);
    const s = await readStore<{ user: { method: string } }>(page);
    expect(s.user.method).toBe("google");
  });

  test("opportunity → article (in-app, no ads) → start application", async ({ page }) => {
    await seed(page, "chidera");
    await page.goto("/app/explore");
    await page.getByRole("link", { name: /Delta Futures Engineering Scholarship 2026/ }).first().click();
    await expect(page).toHaveURL(/\/app\/s\/delta-futures-engineering-2026/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Delta Futures");
    await expect(page.getByText("Advertisement")).toHaveCount(0);
    await page.getByRole("button", { name: "Start application" }).first().click();
    await expect(page).toHaveURL(/\/app\/applications\//);
  });

  test("public article shows labelled ad placeholders for signed-out readers", async ({ page }) => {
    await seed(page, "signedout");
    await page.goto("/s/delta-futures-engineering-2026");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Delta Futures");
    await expect(page.getByText("Advertisement").filter({ visible: true }).first()).toBeVisible();
  });

  test("warning listing has no Apply button", async ({ page }) => {
    await seed(page, "signedout");
    await page.goto("/s/guaranteed-canada-study-grant");
    await expect(page.getByText(/likely scam/i).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Start application|Apply/ })).toHaveCount(0);
  });

  test("unknown /s/* URL shows the 'may have closed' 404", async ({ page }) => {
    const res = await page.goto("/s/delta-futures-engineering-2019");
    expect(res?.status()).toBe(404);
    await expect(page.getByText(/may have closed/i).first()).toBeVisible();
  });
});

test.describe("letters", () => {
  test.describe.configure({ timeout: 120_000 });

  test("letter asks for university and recipient, then lays out a formal letter", async ({ page }) => {
    await page.goto("/demo?seed=chidera-plus");
    await page.waitForSelector("[data-ready]", { timeout: 20_000 });
    await page.goto("/app/letters/new?app=app_delta");
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page.getByRole("heading", { name: "Make it a proper letter" })).toBeVisible();
    await expect(page.getByRole("radio", { name: "At university" })).toHaveAttribute("aria-checked", "true");
    await page.getByLabel("Your university").fill("Sample State University");
    await page.getByLabel("Its address (optional)").fill("PMB 1234\nSample City");
    await expect(page.getByLabel("School or scholarship you’re applying to")).toHaveValue(/Delta Futures/);
    await page.getByLabel("Their address (optional)").fill("12 Sample Road, Sample City");
    await page.getByRole("button", { name: "Continue" }).click();

    await page.getByPlaceholder("e.g. Dr. Okeke").fill("Dr. Ada Okeke");
    await page.getByRole("button", { name: "Next" }).click();
    for (let i = 1; i < 6; i++) {
      const box = page.locator("textarea").first();
      if (!(await box.inputValue())) await box.fill(i === 4 ? "" : "Sample answer for the demo.");
      await page.getByRole("button", { name: /^(Next|Skip|Write the draft)$/ }).click();
    }

    const doc = page.locator("article.pv-paper").first();
    await expect(doc.getByText("Sample State University")).toBeVisible();
    await expect(doc.getByText("PMB 1234 · Sample City")).toBeVisible();
    await expect(doc.getByText(/Re: Letter of recommendation for Chidera/)).toBeVisible();
    await expect(page.locator("#pv-letter")).toHaveValue(/Dear Members of the Delta Futures/, { timeout: 30_000 });
    await expect(page.getByText(/not your university’s logo or crest/)).toBeVisible();

    const s = await readStore<{ letters: Array<{ details?: { university: string; recipientAddress: string } }> }>(page);
    expect(s.letters[0]?.details?.university).toBe("Sample State University");
    expect(s.letters[0]?.details?.recipientAddress).toBe("12 Sample Road, Sample City");
  });
});
