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

  async function toDetails(page: Page) {
    await page.goto("/demo?seed=chidera-plus");
    await page.waitForSelector("[data-ready]", { timeout: 20_000 });
    await page.goto("/app/letters/new?app=app_delta");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: "Put it on official letterhead" })).toBeVisible();
  }

  test("student picks their university and the letter is set on its official letterhead", async ({ page }) => {
    await toDetails(page);
    await expect(page.getByRole("radio", { name: "At university" })).toHaveAttribute("aria-checked", "true");
    await page.getByLabel("Your university").fill("sample st");
    await page.getByRole("listbox").getByRole("button", { name: /Sample State University/ }).click();
    await expect(page.getByTestId("letterhead-picked")).toContainText("Official letterhead");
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
    await expect(doc.locator('[data-letterhead="lh-sample-state"]')).toBeVisible();
    await expect(doc.getByText("Knowledge, Service, Integrity")).toBeVisible();
    await expect(doc.getByText(/Re: Letter of recommendation for Chidera/)).toBeVisible();
    await expect(page.locator("#pv-letter")).toHaveValue(/Dear Members of the Delta Futures/, { timeout: 30_000 });
    await expect(page.getByText(/Set on the official Sample State University letterhead/)).toBeVisible();

    const s = await readStore<{ letters: Array<{ details?: { letterheadId?: string; recipientAddress: string } }> }>(page);
    expect(s.letters[0]?.details?.letterheadId).toBe("lh-sample-state");
    expect(s.letters[0]?.details?.recipientAddress).toBe("12 Sample Road, Sample City");
  });

  test("real Nigerian institutions are in the library (acronym and state search)", async ({ page }) => {
    await toDetails(page);
    const uni = page.getByLabel("Your university");
    await uni.fill("unilag");
    await expect(page.getByRole("listbox").getByRole("button", { name: /University of Lagos/ })).toBeVisible();
    await uni.fill("Yaba College");
    await page.getByRole("listbox").getByRole("button", { name: /Yaba College of Technology/ }).click();
    await expect(page.getByTestId("letterhead-picked")).toContainText("Yaba College of Technology");
    await expect(page.getByTestId("letterhead-picked")).not.toContainText("Sample");
  });

  test("an unknown university can be requested, then added by admin and picked", async ({ page }) => {
    await toDetails(page);
    await page.getByLabel("Your university").fill("Obsidian Hills University");
    await page.getByRole("button", { name: "Ask us to add it" }).click();

    await page.goto("/admin/letterheads");
    const req = page.locator("#requests");
    await expect(req.getByText("Obsidian Hills University")).toBeVisible();
    await req.getByRole("button", { name: "Add" }).click();
    await expect(page.getByLabel("Institution name")).toHaveValue("Obsidian Hills University");
    await page.getByLabel("Address", { exact: true }).fill("PMB 9\nObsidian Hills");
    await page.getByLabel("Source", { exact: true }).fill("Registry office (test)");
    await page.getByRole("button", { name: "Save to library" }).click();
    await expect(page.locator("#library").getByText("Obsidian Hills University")).toBeVisible();
    await expect(req.getByText("No requests yet.")).toBeVisible();

    await page.goto("/app/letters/new?app=app_delta");
    await page.getByRole("button", { name: "Continue" }).click();
    // The typed name is matched to the new letterhead automatically; otherwise pick it from the list.
    const picked = page.getByTestId("letterhead-picked");
    await expect(picked.or(page.getByLabel("Your university"))).toBeVisible();
    if (!(await picked.isVisible())) {
      await page.getByLabel("Your university").fill("Obsidian");
      await page.getByRole("listbox").getByRole("button", { name: /Obsidian Hills University/ }).click();
    }
    await expect(page.getByTestId("letterhead-picked")).toContainText("Obsidian Hills University");
  });
});

test.describe("referrals", () => {
  test("invite link, stage tracker without the goal number, Plus unlocks automatically", async ({ page }) => {
    await seed(page, "chidera");
    await page.goto("/app/invite");
    await expect(page.getByTestId("invite-link")).toContainText("/join/");
    await expect(page.getByTestId("invite-count")).toHaveText("0 friends joined");
    await expect(page.getByText("200")).toHaveCount(0);
    const sim = page.getByRole("button", { name: "Demo: simulate a friend joining" });
    for (let i = 0; i < 12 && (await sim.isVisible()); i++) await sim.click();
    await expect(page.getByText("Plus is on.")).toBeVisible();
    const s = await readStore<{ plan: { tier: string } }>(page);
    expect(s.plan.tier).toBe("plus");
  });

  test("/join/<code> remembers the referrer and opens sign-up", async ({ page, context }) => {
    await seed(page, "signedout");
    await page.goto("/join/abc123");
    await expect(page).toHaveURL(/\/signup\?ref=abc123/);
    const cookies = await context.cookies();
    expect(cookies.find((c) => c.name === "pv_ref")?.value).toBe("abc123");
    await expect.poll(async () => (await readStore<{ referral?: { referredBy?: string } }>(page)).referral?.referredBy).toBe("abc123");
  });
});
