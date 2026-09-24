#!/usr/bin/env node
/**
 * Auth + onboarding quality loop: drives both sign-up paths end to end and
 * screenshots every screen and state.
 *   node scripts/flow-auth.mjs --out shots/auth-flow [--only mobile|desktop] [--theme light|dark] [--part email,google,login,quota,age,cgpa]
 * Needs the dev server on http://localhost:3000 (or --base).
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import sharp from "sharp";

const args = process.argv.slice(2);
const opt = (k, d) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : d;
};
const base = opt("base", "http://localhost:3000");
const out = opt("out", "shots/auth-flow");
const only = opt("only", "");
const themeOnly = opt("theme", "");
const parts = (opt("part", "email,google,login,quota,age,cgpa") || "").split(",");
mkdirSync(out, { recursive: true });

const viewports = [
  { name: "mobile", width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { name: "desktop", width: 1440, height: 900, isMobile: false, hasTouch: false, deviceScaleFactor: 1 },
].filter((v) => !only || v.name === only);
const themes = ["light", "dark"].filter((t) => !themeOnly || t === themeOnly);

// A ~3 MB photo so the on-device compression path runs.
const photo = await sharp({ create: { width: 2200, height: 2900, channels: 3, noise: { type: "gaussian", mean: 150, sigma: 40 } } })
  .jpeg({ quality: 92 })
  .toBuffer();

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined });
const errors = [];

for (const vp of viewports) {
  for (const theme of themes) {
    let n = 0;
    const newPage = async () => {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.isMobile, hasTouch: vp.hasTouch, deviceScaleFactor: vp.deviceScaleFactor, colorScheme: theme, permissions: [] });
      const page = await ctx.newPage();
      page.on("pageerror", (e) => errors.push(`[${vp.name}/${theme}] pageerror ${e.message}`));
      page.on("console", (m) => m.type() === "error" && errors.push(`[${vp.name}/${theme}] console ${m.text().slice(0, 300)}`));
      await page.goto(`${base}/demo?seed=signedout&theme=${theme}`, { waitUntil: "networkidle" });
      await page.waitForSelector("[data-ready]", { timeout: 15000 }).catch(() => {});
      await page.evaluate(() => {
        ["pv:auth:accounts", "pv:auth:codes", "pv:auth:owner", "pv:auth:last", "pv:cgpa:v1"].forEach((k) => localStorage.removeItem(k));
        sessionStorage.clear();
      });
      return { ctx, page };
    };
    const shot = async (page, name, wait = 450) => {
      await page.waitForTimeout(wait);
      const file = `${out}/${String(++n).padStart(2, "0")}-${name}.${vp.name}.${theme}.png`;
      await page.screenshot({ path: file });
      console.log(file);
    };
    const go = async (page, path, wait = 900) => {
      await page.goto(base + path, { waitUntil: "networkidle" }).catch(() => {});
      await page.waitForTimeout(wait);
    };
    const setStore = (page, fn) => page.evaluate(`(() => { const k = "pv:state:v2"; const s = JSON.parse(localStorage.getItem(k) || "{}"); (${fn})(s); localStorage.setItem(k, JSON.stringify(s)); })()`);

    /* ---------------- Email path, then onboarding ---------------- */
    if (parts.includes("email")) {
      const { ctx, page } = await newPage();
      await go(page, "/signup", 1800);
      await shot(page, "signup-country-failed");
      await page.getByTestId("country-change").click();
      await shot(page, "country-sheet");
      await page.getByPlaceholder("Search countries").fill("nig");
      await shot(page, "country-search");
      await page.getByRole("button", { name: /^Nigeria/ }).first().click();
      await shot(page, "signup-country-picked");
      await page.getByTestId("email-continue").click();
      await page.waitForURL("**/signup/email");
      await shot(page, "details-empty");
      await page.getByLabel("Full name").fill("Amaka Eze");
      await page.getByLabel("Email").fill("amaka.eze@gmial.com");
      await page.getByLabel("Full name").click();
      await shot(page, "details-typo");
      await page.getByRole("button", { name: "Fix it" }).click();
      await page.getByLabel("Email").fill("amaka@mailinator.com");
      await page.getByLabel("Phone number").fill("80355");
      await page.getByLabel("Password", { exact: true }).fill("amaka123");
      await page.getByTestId("details-continue").click();
      await shot(page, "details-validation");
      await page.getByRole("button", { name: "Why we ask" }).click();
      await shot(page, "why-we-ask");
      await page.getByRole("button", { name: "Got it" }).click();
      await page.getByLabel("Email").fill("amaka.eze@gmail.com");
      await page.getByLabel("Phone number").fill("8035550142");
      await page.getByLabel("Password", { exact: true }).fill("river-lamp-7-oyster");
      await shot(page, "details-valid");
      await page.getByTestId("details-continue").click();
      await page.waitForURL("**/signup/checks");
      await shot(page, "checks");
      await page.getByTestId("create-account").click();
      await shot(page, "checks-terms-error");
      await page.getByRole("radio", { name: "Undergraduate" }).click();
      await page.getByLabel(/I agree to the/).check();
      await page.getByTestId("optional-choices").click();
      await shot(page, "checks-optional-open");
      await page.getByRole("switch", { name: "Personalise my matches" }).click();
      await page.getByTestId("create-account").click();
      await page.waitForURL("**/verify");
      await page.waitForSelector('input[aria-label="Digit 1"]');
      await shot(page, "verify", 700);
      await page.getByLabel("Digit 1").fill("111111");
      await shot(page, "verify-wrong", 1200);
      await page.getByTestId("try-again").click();
      await page.getByRole("button", { name: /Preview the email/ }).click();
      await shot(page, "verify-email-preview");
      await page.getByRole("button", { name: /Can.t see it/ }).click();
      await shot(page, "verify-help");
      await page.getByRole("button", { name: "Back" }).click();
      await page.getByLabel("Digit 1").fill("123456");
      await page.waitForSelector('[data-testid="setup-profile"]', { timeout: 8000 }).catch(async (e) => { await page.screenshot({ path: `${out}/FAIL.png` }); throw e; });
      await shot(page, "verify-success", 700);
      await page.getByTestId("setup-profile").click();
      await page.waitForURL("**/onboarding");
      await shot(page, "onb-plan", 900);
      await page.getByTestId("onboarding-start").click();
      await shot(page, "onb-level");
      await page.getByTestId("step-continue").click();
      await page.getByRole("button", { name: "Engineering" }).click();
      await page.getByLabel(/^Course/).fill("Electrical & Electronic Engineering");
      await page.getByLabel("Year of study").selectOption("300 level");
      await shot(page, "onb-course");
      await page.getByTestId("step-continue").click();
      await shot(page, "onb-jamb");
      await page.getByLabel("UTME score").fill("268");
      await page.getByLabel("Year").selectOption("2022");
      await page.getByTestId("step-continue").click();
      await shot(page, "onb-waec-consent");
      await page.getByTestId("upload-gallery").click({ force: true });
      await shot(page, "onb-waec-blocked");
      await page.getByLabel(/I agree to Providia storing/).check();
      await page.getByTestId("file-input").setInputFiles({ name: "waec-result.jpg", mimeType: "image/jpeg", buffer: photo });
      await page.waitForSelector('[data-testid="use-scan"]', { timeout: 20000 });
      await shot(page, "onb-scan", 700);
      await page.getByTestId("use-scan").click();
      await shot(page, "onb-confirm");
      await page.getByTestId("grades-confirm").click();
      await shot(page, "onb-confirm-picker", 700);
      await page.getByRole("radio", { name: "B3" }).click();
      await shot(page, "onb-confirm-fixed");
      await page.getByTestId("grades-confirm").click();
      await shot(page, "onb-cgpa");
      await page.getByTestId("help-bubble").click();
      await page.getByLabel("CGPA", { exact: true }).fill("4.21");
      await shot(page, "onb-cgpa-filled-help");
      await page.getByTestId("calculate-cgpa").click();
      await shot(page, "onb-cgpa-calculator", 700);
      await page.getByRole("button", { name: "Close" }).click();
      await page.getByTestId("step-continue").click();
      await shot(page, "onb-student-id");
      await page.getByTestId("upload-next").click();
      await shot(page, "onb-done", 1400);
      await page.getByTestId("see-matches").click();
      await page.waitForURL("**/app");
      await shot(page, "app-after-onboarding", 1200);
      await ctx.close();
    }

    /* ---------------- Google path + linking ---------------- */
    if (parts.includes("google")) {
      const { ctx, page } = await newPage();
      await ctx.addCookies([{ name: "pv_country", value: "NG", url: base }]);
      await go(page, "/signup", 400);
      await shot(page, "g-signup-detecting", 50);
      await page.waitForTimeout(1400);
      await shot(page, "g-signup-detected");
      await page.getByTestId("google-continue").click();
      await shot(page, "g-chooser");
      await page.getByRole("button", { name: /Use another account/ }).click();
      await shot(page, "g-chooser-other");
      await page.getByRole("button", { name: "Back" }).last().click();
      await page.getByRole("button", { name: /Tolu Adeyemi/ }).click();
      await shot(page, "g-connecting", 300);
      await page.waitForURL("**/signup/google");
      await shot(page, "g-finish", 800);
      await page.getByTestId("google-finish").click();
      await shot(page, "g-finish-errors");
      await page.getByLabel("Phone number").fill("8035550199");
      await page.getByLabel(/I agree to the/).check();
      await page.getByTestId("google-finish").click();
      await page.waitForURL("**/onboarding");
      await shot(page, "g-onboarding-plan", 900);
      await page.getByRole("button", { name: "You can finish this later" }).click();
      await page.waitForURL("**/app");
      // Linking: Google account whose email already has an email+password account.
      await setStore(page, "(s) => { s.user = null; }");
      await go(page, "/signup?chooser=1", 1600);
      await page.getByRole("button", { name: /Chidera Nwosu/ }).click();
      await page.waitForURL("**/signup/link**");
      await shot(page, "g-link", 900);
      await page.getByLabel("Providia password").fill("wrong-password");
      await page.getByTestId("link-google").click();
      await shot(page, "g-link-wrong", 900);
      await page.getByLabel("Providia password").fill("Scholarship-2026");
      await page.getByTestId("link-google").click();
      await page.waitForURL("**/app");
      await ctx.close();
    }

    /* ---------------- Log in ---------------- */
    if (parts.includes("login")) {
      const { ctx, page } = await newPage();
      await go(page, "/login");
      await shot(page, "login");
      await page.getByLabel("Email").fill("nobody@example.com");
      await page.getByTestId("login-continue").click();
      await shot(page, "login-not-found", 800);
      await page.getByLabel("Email").fill("ada.okafor@example.com");
      await page.getByTestId("login-continue").click();
      await shot(page, "login-google-only", 800);
      await page.getByRole("button", { name: "Use a different email" }).click();
      await page.getByLabel("Email").fill("chidera.nwosu@example.com");
      await page.getByTestId("login-continue").click();
      await page.waitForURL("**/login/password**");
      await shot(page, "login-password", 700);
      await page.getByLabel("Password", { exact: true }).fill("nope-nope");
      await page.getByTestId("login-submit").click();
      await shot(page, "login-password-wrong", 900);
      await go(page, "/login/new-device?email=chidera.nwosu%40example.com");
      await page.waitForSelector('input[aria-label="Digit 1"]');
      await shot(page, "login-new-device", 600);
      await go(page, "/login/forgot?email=chidera.nwosu%40example.com");
      await page.waitForSelector('input[aria-label="Digit 1"]');
      await page.getByLabel("Digit 1").fill("123456");
      await page.getByTestId("verify-code").click();
      await page.waitForSelector('[data-testid="save-password"]');
      await page.getByLabel("New password").fill("chidera");
      await page.getByTestId("save-password").click();
      await shot(page, "login-forgot-new-password", 600);
      await go(page, "/login?passkey=1");
      await shot(page, "login-passkey");
      await ctx.close();
    }

    /* ---------------- Email quota + code limits ---------------- */
    if (parts.includes("quota")) {
      const { ctx, page } = await newPage();
      const clear = () => page.evaluate(() => localStorage.removeItem("pv:auth:codes"));
      for (const q of ["slow", "capped", "queued"]) {
        await clear();
        await setStore(page, `(s) => { s.admin = { ...(s.admin || {}), emailQuota: "${q}" }; }`);
        await go(page, "/login/new-device?email=chidera.nwosu%40example.com&mode=code", 1500);
        await shot(page, `quota-${q}`);
      }
      await clear();
      await setStore(page, `(s) => { s.admin = { ...(s.admin || {}), emailQuota: "ok" }; }`);
      await go(page, "/login/new-device?email=chidera.nwosu%40example.com&mode=code", 1500);
      await page.getByRole("button", { name: /Preview the email/ }).click();
      await page.getByRole("button", { name: /make this code expire/ }).click();
      await shot(page, "code-expired");
      await page.getByTestId("send-new-code").click();
      await page.waitForSelector('input[aria-label="Digit 1"]');
      for (let i = 0; i < 5; i++) {
        await page.getByLabel("Digit 1").fill("000000");
        await page.getByTestId("verify-code").click().catch(() => {});
        await page.waitForTimeout(800);
        const again = page.getByTestId("try-again");
        if (await again.isVisible().catch(() => false)) await again.click();
      }
      await shot(page, "code-too-many", 600);
      await ctx.close();
    }

    /* ---------------- Under 18 ---------------- */
    if (parts.includes("age")) {
      const { ctx, page } = await newPage();
      await setStore(
        page,
        `(s) => { s.user = { id: "u_minor", email: "ife.minor@example.com", fullName: "Ife Balogun", method: "email", emailVerified: true, passwordHash: null, googleLinked: false, createdAt: Date.now(), staySignedIn: true }; s.profile = { ...(s.profile || {}), country: "NG", countrySource: "manual", level: "secondary", isAdult: false, onboarded: false, onboardingStep: 0, exams: {}, skipped: [], guardian: { name: "", email: "", status: "none" } }; }`,
      );
      await go(page, "/age");
      await shot(page, "age");
      await page.getByLabel("Day").selectOption("14");
      await page.getByLabel("Month").selectOption("3");
      await page.getByLabel("Year").selectOption("2010");
      await page.getByTestId("age-continue").click();
      await page.waitForURL("**/guardian");
      await shot(page, "guardian-explain", 700);
      await page.getByTestId("guardian-continue").click();
      await shot(page, "guardian-form");
      await page.getByLabel("Their name").fill("Funmi Balogun");
      await page.getByLabel("Their email").fill("funmi.balogun@example.com");
      await page.getByTestId("send-approval").click();
      await shot(page, "guardian-sent");
      await page.getByTestId("guardian-next").click();
      await page.waitForURL("**/onboarding");
      await page.getByTestId("onboarding-start").click();
      await page.getByTestId("step-continue").click();
      await page.getByRole("button", { name: "Science" }).click();
      await page.getByTestId("step-continue").click();
      await shot(page, "onb-minor-locked");
      await page.getByTestId("grades-manual").click();
      await shot(page, "onb-manual-grades");
      await ctx.close();
    }

    /* ---------------- CGPA tool ---------------- */
    if (parts.includes("cgpa")) {
      const { ctx, page } = await newPage();
      await go(page, `/demo?seed=chidera&theme=${theme}`, 1200);
      await page.evaluate(() => localStorage.removeItem("pv:cgpa:v1"));
      await go(page, "/app/tools/cgpa", 1500);
      await shot(page, "cgpa-empty");
      await page.getByRole("button", { name: /fill with sample courses/ }).click();
      await shot(page, "cgpa-semester");
      await page.getByTestId("grade-button").nth(3).click();
      await shot(page, "cgpa-grade-picker", 700);
      await page.getByRole("radio", { name: /^B/ }).click();
      await page.getByTestId("cgpa-semesters").click();
      await page.getByTestId("add-semester").click();
      await page.getByTestId("cgpa-semesters").click();
      await shot(page, "cgpa-semesters");
      await page.getByTestId("cgpa-pill").click();
      await shot(page, "cgpa-result");
      await page.getByTestId("cgpa-save").click();
      await shot(page, "cgpa-saved");
      await ctx.close();
    }
  }
}
await browser.close();
if (errors.length) {
  console.log("\nERRORS:");
  for (const e of [...new Set(errors)]) console.log(e);
}
