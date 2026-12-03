import { createHash, randomUUID } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { SIGNUP_TERMS_VERSION } from "../src/lib/auth/signup-terms-version";

test.skip(process.env.PROVIDIA_RUNTIME_SAVE_BROWSER !== "1", "Requires the CI-only disposable Supabase stack");
test.use({ serviceWorkers: "block", screenshot: "off", trace: "off", video: "off" });

test("an explicit runtime-only scholarship save reaches private storage and restores after clean-browser login", async ({ page, browser }) => {
  test.setTimeout(110_000);
  const app = process.env.NEXT_PUBLIC_SITE_URL;
  const db = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (process.env.CI !== "true" || process.env.SIGNUP_COMPLETION_GATE !== "1" ||
      app !== "http://127.0.0.1:3137" || !/^http:\/\/(127\.0\.0\.1|localhost):54321$/.test(db ?? "") ||
      !db || process.env.PW_BASE_URL !== app || !anon || !secret) {
    throw new Error("Refusing to run outside the CI-only loopback fixture");
  }
  const fence = async (context: BrowserContext) => {
    await context.route("**/*", (route) => {
      const origin = new URL(route.request().url()).origin;
      return origin === app || origin === db ? route.continue() : route.abort();
    });
  };
  await fence(page.context());
  const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
  const admin = createClient(db, secret, options);
  const auth = createClient(db, anon, options);
  const publicDb = createClient(db, anon, options);
  const nonce = randomUUID();
  const email = "durable-save-" + nonce + "@example.test";
  const password = "DemoSave!a9-" + nonce;
  const passwordHash = createHash("sha256").update("providia-demo:" + password).digest("hex");
  const slug = "qa-durable-save-" + nonce;
  const title = "QA runtime-only scholarship";
  const path = "/app/s/" + slug;
  const source = "https://provider.example.test/runtime/" + nonce;
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const deadline = new Date(now.getTime() + 86_400_000 * 30).toISOString().slice(0, 10);
  const created = await admin.auth.admin.createUser({ email, password: passwordHash, email_confirm: true });
  if (!created.data.user || created.error) throw new Error("Disposable account creation failed");
  const id = created.data.user.id;
  try {
    const seeded = await admin.from("collected_opportunities").insert({
      slug, status: "live", deadline, official_key: source, title_key: slug,
      record: {
        slug, title, shortTitle: title, status: "live", type: "scholarship", officialUrl: source,
        sources: [source, "https://corroboration.example.test/runtime/" + nonce],
        summary: "Synthetic fixture. Not a real grant.", provider: "QA provider", hostCountry: "CA",
        eligibleCountries: "any", deadline, levels: ["undergraduate"], lastVerified: today,
      },
    });
    expect(seeded.error?.code ?? "ok").toBe("ok");
    const exposed = await publicDb.from("collected_opportunities").select("slug").eq("slug", slug).maybeSingle();
    expect(exposed.error?.code ?? "ok", "anonymous runtime catalogue access").toBe("ok");
    expect(exposed.data?.slug, "synthetic opportunity visible to runtime query").toBe(slug);

    const signed = await auth.auth.signInWithPassword({ email, password: passwordHash });
    const token = signed.data.session?.access_token;
    if (!token || signed.error) throw new Error("Disposable signup fixture could not authenticate");
    const completion = await fetch(app + "/api/profile/signup-completion", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ country: "NG", countrySource: "manual", terms: true, termsVersion: SIGNUP_TERMS_VERSION }),
      redirect: "error",
    });
    expect(completion.status).toBe(200);

    async function login(target: Page) {
      const loginPath = "/login/password?email=" + encodeURIComponent(email) + "&next=" + encodeURIComponent(path);
      expect((await target.goto(loginPath))?.ok()).toBe(true);
      await expect(target.getByRole("heading", { name: "Enter your password" })).toBeVisible();
      await target.getByLabel("Password", { exact: true }).fill(password);
      const authRequest = target.waitForResponse((r) => r.url().startsWith(db + "/auth/v1/token") && r.request().method() === "POST");
      await target.getByTestId("login-submit").click();
      expect((await authRequest).status()).toBe(200);
      await expect(target).toHaveURL(/\/(?:onboarding|app\/s\/qa-durable-save-[a-f0-9-]+)(?:\?.*)?$/);
    }
    async function savedInDatabase() {
      const read = await auth.from("user_state").select("state").eq("user_id", id).maybeSingle();
      if (read.error) throw new Error("Owner read request failed: " + read.error.code);
      const saved = (read.data?.state as { saved?: string[] } | undefined)?.saved ?? [];
      return saved.filter((value) => value === slug).length;
    }

    await login(page);
    const headline = page.getByRole("heading", { name: title, exact: true, level: 1 });
    const firstTime = page.getByRole("heading", { name: /What do you want Providia to help you do first/ });
    await expect(firstTime.or(headline)).toBeVisible();
    if (await firstTime.isVisible()) {
      await page.getByRole("button", { name: /Find the right opportunities/ }).click();
      await page.getByRole("button", { name: "You can finish this later" }).click();
      await expect(page).toHaveURL(/\/app\/explore$/);
      const stateFlags = await page.evaluate(() => {
        const s = JSON.parse(localStorage.getItem("pv:state:v2") ?? "{}");
        return [Boolean(s.user), Boolean(s.profile?.onboarded)];
      });
      console.info("local flags after onboarding [authenticated, onboarded]:", stateFlags);
      const response = await page.goto(path);
      console.info("runtime article navigation:", response?.status() ?? 0);
    }
    try {
      await expect(headline).toBeVisible();
    } catch (e) {
      console.info("runtime article path:", new URL(page.url()).pathname.replace(slug, ":slug"));
      console.info("runtime article headings:", await page.getByRole("heading", { level: 1 }).allTextContents());
      throw e;
    }
    await expect(page.getByRole("button", { name: /^Save(?: for later)?$/ }).first()).toBeVisible();
    expect(await savedInDatabase()).toBe(0);
    await page.getByRole("button", { name: /^Save(?: for later)?$/ }).first().click();
    await expect(page.getByRole("button", { name: /^Saved(?: — tap to remove)?$/ }).first()).toBeVisible();
    await expect.poll(savedInDatabase, { timeout: 20_000 }).toBe(1);

    // The browser has not shared cookies, session storage or local storage with this context.
    const second = await browser.newContext({ baseURL: app, serviceWorkers: "block" });
    try {
      await fence(second);
      const restored = await second.newPage();
      await login(restored);
      try {
        await expect(restored.getByRole("button", { name: /^Saved(?: — tap to remove)?$/ }).first()).toBeVisible();
        await expect(restored).toHaveURL(app + path);
      } catch (e) {
        console.info("clean-browser path:", new URL(restored.url()).pathname.replace(slug, ":slug"));
        console.info("clean-browser headings:", await restored.getByRole("heading", { level: 1 }).allTextContents());
        throw e;
      }
      expect(await savedInDatabase()).toBe(1);
    } finally {
      await second.close();
    }

    const anonymous = await publicDb.from("user_state").select("state").eq("user_id", id);
    // RLS returns no rows (or an explicit insufficient-privilege response), never account state.
    if (anonymous.error) expect(anonymous.error.code).toBe("42501");
    else expect(anonymous.data).toEqual([]);
  } finally {
    await admin.from("collected_opportunities").delete().eq("slug", slug);
    await admin.auth.admin.deleteUser(id);
  }
});
