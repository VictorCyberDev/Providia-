import { expect, test, type Page } from "@playwright/test";
import { OPPORTUNITIES } from "../src/data/opportunities";
import { readStore, seed } from "./helpers";
import { defaultState } from "../src/lib/store";
import { assessOpportunity, fitLabel, intelProfileOf, opportunityRadar } from "../src/lib/intel";
import { chideraState } from "./fixtures/chidera";

/** Tests use whichever live listing has an article, since real listings change daily. */
const SOON = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
const LIVE = OPPORTUNITIES.find((o) => o.trust === "verified" && o.article && (!o.deadline || o.deadline > SOON)) ?? OPPORTUNITIES[0]!;

/** Core user journeys (Phase 1 smoke): both sign-up paths, onboarding, opportunity → article, closed 404. */

async function freshSignedOut(page: Page) {
  await seed(page, "signedout");
  // Local test runs use the device-only auth adapter (no Supabase keys), which keeps its own account list and code limits.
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
  const intentChoice = page.getByRole("button", { name: /Tell me what matters today/ });
  if (await intentChoice.isVisible().catch(() => false)) await intentChoice.click();
  await page.getByTestId("onboarding-start").click();
  const nationalityField = page.getByLabel("Nationality / citizenship");
  if (await nationalityField.isVisible().catch(() => false)) {
    await nationalityField.selectOption({ index: 1 });
    await page.getByLabel("Country of residence").selectOption({ index: 1 });
    await page.getByTestId("step-continue").click();
  }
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
    await page.getByLabel("Digit 1").fill("123456");
    await page.getByTestId("setup-profile").click();
    await finishOnboarding(page);
    const s = await readStore<{ user: { email: string; method: string; emailVerified: boolean } }>(page);
    expect(s.user.method).toBe("email");
    expect(s.user.emailVerified).toBe(true);
  });

  test("opportunity → article (in-app, no ads) → start application", async ({ page }) => {
    await seed(page, "chidera");
    await page.goto("/app/explore");
    await page.goto(`/app/s/${LIVE.slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText((LIVE.article?.headline ?? LIVE.title).slice(0, 12));
    await expect(page.getByText("Advertisement")).toHaveCount(0);
    await page.getByRole("button", { name: "Start application" }).first().click();
    await expect(page).toHaveURL(/\/app\/applications\//);
  });

  test("public article shows no empty ad boxes while no ad network is connected", async ({ page }) => {
    await seed(page, "signedout");
    if (LIVE.trust !== "verified") {
      const response = await page.goto(`/s/${LIVE.slug}`);
      expect(response?.status()).toBe(200);
      await expect(page).toHaveURL(/\/opportunities\//);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/i);
      await expect(page.locator("[data-ad-slot]")).toHaveCount(0);
      return;
    }
    await page.goto(`/s/${LIVE.slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText((LIVE.article?.headline ?? LIVE.title).slice(0, 12));
    await expect(page.locator("[data-ad-slot]")).toHaveCount(0);
  });

  test("unknown /s/* URL shows the 'may have closed' 404", async ({ page }) => {
    const res = await page.goto("/s/some-scholarship-that-closed-2019");
    expect(res?.status()).toBe(404);
    await expect(page.getByText(/may have closed/i).first()).toBeVisible();
  });
});

test.describe("letters", () => {
  test.describe.configure({ timeout: 120_000 });

  async function toDetails(page: Page) {
    await seed(page, "chidera-plus");
    await page.goto("/app/letters/new?app=app_delta");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: "Prepare your recommendation letter" })).toBeVisible();
  }

  test("referee link: the referee edits, approves and can download the letter", async ({ page }) => {
    const posts: Array<{ action: string; text: string; confirm?: boolean }> = [];
    await page.route("**/api/r/tok_review_link_123456789", async (route) => {
      if (route.request().method() === "POST") {
        const b = route.request().postDataJSON() as { action: string; text: string; confirm?: boolean };
        posts.push(b);
        return route.fulfill({ json: { status: b.action === "sign" ? "signed" : b.action === "changes" ? "changes" : "opened" } });
      }
      return route.fulfill({
        json: {
          studentName: "Chidera Obi",
          refereeName: "Dr. Ada Okeke",
          details: { inUniversity: true, university: "University of Lagos", department: "Department of Physics", universityAddress: "Akoka, Lagos", recipient: "Commonwealth Scholarship Commission", recipientAddress: "", blankLetterhead: false },
          date: Date.UTC(2026, 9, 1),
          text: "I have taught Chidera for two years and [describe a moment]. She is among the most able students I have supervised.",
          status: "opened",
          note: null,
          signedAt: null,
        },
      });
    });
    await page.goto("/r/tok_review_link_123456789");
    await expect(page.getByRole("heading", { level: 1, name: "Review Chidera’s letter" })).toBeVisible();
    await expect(page.locator("article.pv-paper").first().getByText(/Re: Letter of recommendation for Chidera Obi/)).toBeVisible();
    const box = page.getByLabel("Letter text");
    await box.fill("I have taught Chidera for two years and she led our lab's solar project. She is among the most able students I have supervised.");
    const approve = page.getByRole("button", { name: "Approve letter" });
    await expect(approve).toBeDisabled();
    await page.getByLabel(/it reflects my own view/).check();
    await approve.click();
    await expect(page.getByRole("heading", { level: 1, name: "You approved this letter" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Download PDF" })).toBeVisible();
    const sign = posts.find((p) => p.action === "sign");
    expect(sign?.confirm).toBe(true);
    expect(sign?.text).toContain("solar project");
  });

  test("a referee link that was turned off says so", async ({ page }) => {
    await page.route("**/api/r/tok_turned_off_link_1234567", (route) => route.fulfill({ status: 410, json: { reason: "revoked" } }));
    await page.goto("/r/tok_turned_off_link_1234567");
    await expect(page.getByText("The student turned this link off")).toBeVisible();
  });

  test("Free plan: 5 letters a month, and free accounts can still pick an official letterhead", async ({ page }) => {
    await seed(page, "chidera");
    await page.goto("/app/letters");
    await expect(page.getByText(/Free plan: \d of 5 letters left this month/)).toBeVisible();
    await page.goto("/app/letters/new?app=app_delta");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel("Your university").fill("unilag");
    await page.getByRole("listbox").getByRole("button", { name: /University of Lagos/ }).click();
    await expect(page.getByTestId("letterhead-picked")).toContainText("Official letterhead");
  });

  test("student picks their university and the letter is set on its official letterhead", async ({ page }) => {
    await toDetails(page);
    await expect(page.getByRole("radio", { name: "At university" })).toHaveAttribute("aria-checked", "true");
    await page.getByLabel("Your university").fill("unilag");
    await page.getByRole("listbox").getByRole("button", { name: /University of Lagos/ }).click();
    await expect(page.getByTestId("letterhead-picked")).toContainText("Official letterhead");
    await expect(page.getByLabel("School or scholarship you’re applying to")).toHaveValue(/Commonwealth/);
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
    await expect(doc.locator('[data-letterhead="ng-unilag"]')).toBeVisible();
    await expect(doc.getByText("In deed and in truth")).toBeVisible();
    await expect(doc.getByText(/Re: Letter of recommendation for Chidera/)).toBeVisible();
    await expect(page.locator("#pv-letter")).toHaveValue(/Dear Members of the Commonwealth/, { timeout: 30_000 });
    await expect(page.getByText(/Set on the official University of Lagos letterhead/)).toBeVisible();

    const s = await readStore<{ letters: Array<{ details?: { letterheadId?: string; recipientAddress: string } }> }>(page);
    expect(s.letters[0]?.details?.letterheadId).toBe("ng-unilag");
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

test.describe("prep tools", () => {
  test("CV builder starts from the profile, keeps roles and saves to the account data", async ({ page }) => {
    await seed(page, "chidera");
    await page.goto("/app/applications");
    await page.getByRole("link", { name: /CV builder/ }).click();
    await expect(page).toHaveURL(/\/app\/tools\/cv/);
    await expect(page.getByLabel("Full name")).not.toHaveValue("");
    await page.getByRole("button", { name: "Add a role" }).click();
    await page.getByLabel("Role", { exact: true }).fill("President");
    await page.getByLabel("Organisation").fill("Physics Students’ Association");
    await page.getByLabel("Bullet points (one per line)").fill("Led 12 volunteers\nRan a weekly tutoring club for 40 students");
    await expect(page.getByRole("button", { name: "Download PDF" })).toBeEnabled();
    await expect(page.locator("#pv-letter-print")).toContainText("Ran a weekly tutoring club for 40 students");
    await expect
      .poll(async () => (await readStore<{ cv?: { roles: Array<{ role: string; bullets: string[] }> } }>(page)).cv?.roles[0]?.bullets.length)
      .toBe(2);
  });

  test("voice: words are kept even when the phone never marks speech as final", async ({ page }) => {
    await page.addInitScript(() => {
      class FakeRec {
        lang = "";
        continuous = false;
        interimResults = false;
        onresult: ((e: unknown) => void) | null = null;
        onerror: ((e: unknown) => void) | null = null;
        onend: (() => void) | null = null;
        start() {
          // Interim-only result (as Android/iOS often send), then the session ends on its own.
          setTimeout(() => this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: "I led twelve volunteers" }], { isFinal: false })] }), 50);
          setTimeout(() => this.onend?.(), 150);
        }
        stop() {
          this.onend?.();
        }
      }
      Object.assign(window, { SpeechRecognition: FakeRec, webkitSpeechRecognition: FakeRec });
    });
    await seed(page, "chidera");
    await page.goto("/app/tools/cv");
    await page.getByRole("button", { name: "Add a role" }).click();
    await page.getByRole("button", { name: "Speak your notes" }).click();
    await expect(page.getByLabel("What you did (rough notes)")).toHaveValue(/I led twelve volunteers/);
  });

  test("interview practice is reachable from Applications", async ({ page }) => {
    await seed(page, "chidera");
    await page.goto("/app/applications");
    await page.getByRole("link", { name: /Interview practice/ }).click();
    await expect(page).toHaveURL(/\/app\/tools\/interview/);
    await expect(page.getByRole("heading", { name: "Interview practice" }).first()).toBeVisible();
  });
});

test.describe("intelligence profile and payments", () => {
  test("goals and preferences are optional and saved to the profile", async ({ page }) => {
    await seed(page, "chidera");
    await page.goto("/app/me");
    await page.getByRole("link", { name: /Goals and preferences/ }).click();
    await expect(page).toHaveURL(/\/app\/me\/goals/);
    await page.getByRole("button", { name: "Fellowships" }).click();
    await page.getByRole("button", { name: "Scholarships" }).click();
    await page.getByRole("switch", { name: /Full funding only/ }).click();
    await expect
      .poll(async () => {
        const s = await readStore<{ profile: { goals?: string[]; constraints?: { fullFundingOnly?: boolean } } }>(page);
        return `${(s.profile.goals ?? []).sort().join(",")}|${s.profile.constraints?.fullFundingOnly}`;
      })
      .toBe("fellowship,scholarship|true");
  });

  test("Plus checkout opens Paystack and the return page confirms on the server", async ({ page }) => {
    await page.route("**/api/pay/start", (r) => r.fulfill({ json: { url: "/app/plan/return?reference=pv_test_123456" } }));
    await page.route("**/api/pay/verify**", (r) => r.fulfill({ json: { ok: true } }));
    await seed(page, "chidera");
    await page.goto("/app/plan/checkout");
    await page.getByRole("radio", { name: /3 months/ }).check();
    await expect(page.getByRole("button", { name: /Pay ₦16,500 with Paystack/ })).toBeVisible();
    await page.getByRole("button", { name: /Pay ₦16,500 with Paystack/ }).click();
    await expect(page).toHaveURL(/\/app\/plan\/return/);
    await expect(page.getByRole("heading", { name: "Plus is on" })).toBeVisible();
  });

  test("a failed payment says so and offers to try again", async ({ page }) => {
    await page.route("**/api/pay/verify**", (r) => r.fulfill({ status: 402, json: { ok: false, reason: "failed" } }));
    await seed(page, "chidera");
    await page.goto("/app/plan/return?reference=pv_test_123456");
    await expect(page.getByRole("heading", { name: "The payment didn’t go through" })).toBeVisible();
  });
});

test.describe("referrals", () => {
  test("invite link and stage tracker, without the goal number", async ({ page }) => {
    await seed(page, "chidera");
    await page.goto("/app/invite");
    await expect(page.getByTestId("invite-link")).toContainText("/join/");
    await expect(page.getByTestId("invite-count")).toHaveText("0 friends active");
    await expect(page.getByRole("list", { name: "Progress toward free Plus" })).toBeVisible();
    await expect(page.getByText("200")).toHaveCount(0);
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

test.describe("opportunity intelligence", () => {
  /** What the intelligence layer says for the seeded student, computed here from the same data the app uses. */
  const today = new Date().toISOString().slice(0, 10);
  const st = chideraState({ settings: defaultState.settings, cookieConsent: null, admin: defaultState.admin });
  const profile = intelProfileOf(st.profile, st.consents.personalise.on);
  const assets = { vault: st.vault, letters: st.letters, cv: st.cv };

  test("Home radar shows the top opportunity, its match and one next action, traceable to the intel layer", async ({ page }) => {
    const top = opportunityRadar({ opportunities: OPPORTUNITIES, profile, assets, applications: st.applications, hidden: st.hidden, today })[0]!;
    await seed(page, "chidera");
    await page.goto("/app");
    const radar = page.getByTestId("radar");
    await expect(radar).toBeVisible();
    await expect(radar.getByRole("heading", { level: 2 })).toHaveText(top.o.shortTitle);
    await expect(page.getByTestId("radar-fit")).toHaveText(fitLabel(top.match));
    await expect(page.getByTestId("radar-next")).toHaveText(top.next!.action.label);
    await radar.getByRole("link", { name: "See why" }).click();
    await expect(page).toHaveURL(new RegExp(`/app/s/${top.o.slug}`));
    await expect(page.getByRole("heading", { name: "Why you’re seeing this" })).toBeVisible();
  });

  test("the opportunity page explains the match from structured facts and links the next step to a real tool", async ({ page }) => {
    const intel = assessOpportunity(LIVE, profile, assets, st.applications.find((a) => a.oppId === LIVE.id) ?? null, today);
    await seed(page, "chidera");
    await page.goto(`/app/s/${LIVE.slug}`);
    await expect(page.getByTestId("why-fit")).toHaveText(fitLabel(intel.match));
    for (const r of intel.why.strengths) await expect(page.locator("#why").getByText(r.text, { exact: true })).toBeVisible();
    if (intel.next) {
      await expect(page.getByTestId("why-next")).toHaveText(intel.next.action.label);
      if (!intel.next.action.external) {
        await page.locator("#why").getByRole("button", { name: "Go" }).click();
        await expect(page).not.toHaveURL(new RegExp(`/app/s/${LIVE.slug}$`));
      }
    }
  });

  test("signed-out visitors never see a match or a why panel", async ({ page }) => {
    await seed(page, "signedout");
    await page.goto(`/s/${LIVE.slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("#why")).toHaveCount(0);
  });
});
