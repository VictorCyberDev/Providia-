import { createHash, randomUUID } from "node:crypto";
import { expect, test, type BrowserContext } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { SCHOLARSHIP_SAVE_INTENT_KEY } from "../src/lib/scholarship-save-intent";

test.skip(process.env.PROVIDIA_SCHOLARSHIP_OTP_BROWSER !== "1", "Requires the CI-only disposable Supabase stack");
test.use({ serviceWorkers: "block", screenshot: "off", trace: "off", video: "off" });

test("new email signup from a public scholarship preserves explicit first save and respects optional cookie choice", async ({ page }, info) => {
  test.setTimeout(150_000);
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
  const password = "Wren.Trail9!Brass." + randomUUID();
  const slug = "qa-durable-save-" + nonce;
  const title = "QA runtime-only scholarship";
  const path = "/app/s/" + slug;
  const source = "https://provider.example.test/runtime/" + nonce;
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const deadline = new Date(now.getTime() + 86_400_000 * 30).toISOString().slice(0, 10);
  const mail = "http://127.0.0.1:54324";
  const allowsAnalytics = info.project.name === "desktop";
  const listMatch = async () => {
    const listed = await admin.auth.admin.listUsers({ page: 1, perPage: 100 });
    if (listed.error) throw new Error("Could not read disposable user metadata");
    return listed.data.users.find((candidate) => candidate.email === email);
  };
  expect(await listMatch(), "no account exists before signup").toBeUndefined();
  const beacons: string[] = [];
  page.on("request", (request) => {
    if (request.url() !== app + "/api/t" || request.method() !== "POST") return;
    try {
      const body = request.postDataJSON() as { n?: string };
      if (body.n === "scholarship_save_signup_start" || body.n === "scholarship_save_signup_complete") beacons.push(body.n);
    } catch { /* No request contents are logged. */ }
  });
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

    const publicLink = "/opportunities/" + slug;
    expect((await page.goto(publicLink))?.ok()).toBe(true);
    await expect(page.getByRole("heading", { level: 1, name: title, exact: true })).toBeVisible();
    const choices = page.getByRole("region", { name: "Cookie choices" });
    await choices.getByRole("button", { name: allowsAnalytics ? "Accept all" : "Reject all", exact: true }).click();
    await expect(choices).toHaveCount(0);
    const action = page.locator('[data-action-placement="hero"]');
    await expect(action.getByRole("link", { name: "View official provider page" })).toHaveAttribute("href", source);
    await action.getByRole("link", { name: "Create a free account to save this scholarship" }).click();
    await expect(page).toHaveURL(/\/signup$/);
    const intent = await page.evaluate((key) => {
      const raw = sessionStorage.getItem(key);
      return raw ? JSON.parse(raw) as { slug: string; fromSignup: boolean; consentedStart?: boolean } : null;
    }, SCHOLARSHIP_SAVE_INTENT_KEY);
    expect(intent?.slug).toBe(slug);
    expect(intent?.fromSignup).toBe(true);
    expect(intent?.consentedStart).toBe(allowsAnalytics ? true : undefined);

    await page.getByTestId("email-continue").click();
    await expect(page).toHaveURL(/\/signup\/email$/);
    await page.getByTestId("signup-country-requirement").getByTestId("country-change").click();
    await page.getByPlaceholder("Search countries").fill("Canada");
    await page.getByRole("button", { name: /Canada/ }).click();
    await page.getByLabel("Full name", { exact: true }).fill("Avery Green");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Phone number", { exact: true }).fill("4165550123");
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByTestId("details-continue").click();
    try {
      await expect(page).toHaveURL(/\/signup\/checks$/);
    } catch (error) {
      console.info("Details validation categories [name,email,phone,password]:", await page.locator("input[name=name], input[name=email], input[type=tel], input[autocomplete=new-password]").evaluateAll((fields) => fields.map((field) => field.getAttribute("aria-invalid") === "true")));
      console.info("Manual country confirmation requested:", await page.getByText("Select or confirm your country to continue.").isVisible());
      throw error;
    }
    await page.getByRole("radio", { name: "Undergraduate", exact: true }).click();
    await page.getByRole("checkbox", { name: /I agree to the Terms and Privacy Policy/ }).check();
    await page.getByTestId("create-account").click();
    await expect(page).toHaveURL(/\/verify$/);

    const findCode = async () => {
      const list = await fetch(mail + "/api/v1/messages");
      if (!list.ok) return "";
      const contents = await list.json() as { messages?: Array<{ ID?: string; To?: unknown }>; Messages?: Array<{ ID?: string; To?: unknown }> };
      const message = (contents.messages ?? contents.Messages ?? []).find((message) => JSON.stringify(message.To).includes(email));
      if (!message?.ID) return "";
      const response = await fetch(mail + "/api/v1/message/" + encodeURIComponent(message.ID));
      if (!response.ok) return "";
      const receipt = await response.json() as { HTML?: string; Text?: string };
      return /Local QA code:\s*(\d{6})\b/.exec((receipt.Text ?? "") + "\n" + (receipt.HTML ?? ""))?.[1] ?? "";
    };
    let code = "";
    await expect.poll(async () => {
      code = await findCode();
      return code.length;
    }, { timeout: 20_000, message: "loopback Mailpit supplies six OTP digits; never print them" }).toBe(6);
    const unverified = await listMatch();
    expect(unverified, "GoTrue creates the pending account only after the UI requests a code").toBeDefined();
    expect(Boolean(unverified?.email_confirmed_at)).toBe(false);

    // Never assert on raw field values or network payloads containing the disposable OTP.
    const completed = page.waitForResponse((response) => response.url() === app + "/api/profile/signup-completion" &&
      response.request().method() === "POST");
    for (let i = 0; i < 6; i++) await page.getByLabel("Digit " + (i + 1), { exact: true }).fill(code[i]!);
    const verify = page.getByTestId("verify-code");
    if (await verify.isVisible()) await verify.click();
    expect((await completed).status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Email verified", exact: true })).toBeVisible();
    expect(Boolean((await listMatch())?.email_confirmed_at)).toBe(true);

    await page.getByTestId("setup-profile").click();
    await page.getByRole("button", { name: /Find the right opportunities/ }).click();
    await page.getByRole("button", { name: "You can finish this later" }).click();
    const notice = page.getByRole("complementary", { name: "Scholarship you were viewing" });
    await expect(notice).toBeVisible();
    await notice.getByRole("link", { name: "Return to scholarship" }).click();
    await expect(page).toHaveURL(app + path);
    const save = page.getByRole("button", { name: /^Save(?: for later)?$/ }).first();
    await expect(save).toBeVisible();

    const passwordHash = createHash("sha256").update("providia-demo:" + password).digest("hex");
    const signed = await auth.auth.signInWithPassword({ email, password: passwordHash });
    if (!signed.data.user || signed.error) throw new Error("Newly verified account password did not work");
    const id = signed.data.user.id;
    const savedInDatabase = async () => {
      const read = await auth.from("user_state").select("state").eq("user_id", id).maybeSingle();
      if (read.error) throw new Error("Authenticated owner read failed: " + read.error.code);
      const list = (read.data?.state as { saved?: string[] } | undefined)?.saved ?? [];
      return list.filter((value) => value === slug).length;
    };

    expect(await savedInDatabase()).toBe(0);
    await save.click();
    await expect(page.getByRole("button", { name: /^Saved(?: — tap to remove)?$/ }).first()).toBeVisible();
    await expect.poll(savedInDatabase, { timeout: 20_000 }).toBe(1);
    expect(await page.evaluate((key) => sessionStorage.getItem(key), SCHOLARSHIP_SAVE_INTENT_KEY)).toBeNull();
    await page.reload();
    await expect(page.getByRole("button", { name: /^Saved(?: — tap to remove)?$/ }).first()).toBeVisible();
    // The app intentionally suppresses optional telemetry under navigator.webdriver.
    // We assert preservation of consent qualification and absence of collector traffic here, not telemetry delivery.
    expect(await page.evaluate(() => navigator.webdriver)).toBe(true);
    expect(beacons).toEqual([]);
    const consent = await page.evaluate(() => {
      const raw = localStorage.getItem("pv:state:v2");
      return raw ? Boolean(JSON.parse(raw).cookieConsent?.analytics) : null;
    });
    expect(consent).toBe(allowsAnalytics);
  } finally {
    await admin.from("collected_opportunities").delete().eq("slug", slug);
    const account = await listMatch();
    if (account) await admin.auth.admin.deleteUser(account.id);
  }
});
