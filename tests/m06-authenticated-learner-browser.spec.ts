import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test, type BrowserContext } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { SIGNUP_TERMS_VERSION } from "../src/lib/auth/signup-terms-version";

test.skip(process.env.M06_REAL_BROWSER !== "1", "Requires a loopback-only disposable Supabase stack");
test.use({ serviceWorkers: "block", screenshot: "off", trace: "off", video: "off" });

test("real password form, authenticated enrollment, scored lesson, reload and cookie isolation", async ({ page, browser }) => {
  const app = process.env.NEXT_PUBLIC_SITE_URL;
  const db = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (process.env.CI !== "true" || process.env.SIGNUP_COMPLETION_GATE !== "1" ||
      app !== "http://127.0.0.1:3137" || !/^http:\/\/(127\.0\.0\.1|localhost):54321$/.test(db ?? "") || !db ||
      process.env.PW_BASE_URL !== app || !anon || !secret) {
    throw new Error("Refusing to run outside the CI-only loopback fixture");
  }
  const addFence = async (context: BrowserContext) => {
    await context.route("**/*", (route) => {
      const origin = new URL(route.request().url()).origin;
      return origin === app || origin === db ? route.continue() : route.abort();
    });
  };
  await addFence(page.context());

  const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
  const admin = createClient(db, secret, options);
  const auth = createClient(db, anon, options);
  const email = "m06-browser-" + randomUUID() + "@example.test";
  const password = "Learn!a9-" + randomUUID();
  // LoginPassword hashes passwords before sending them to GoTrue; mirror only this fixture setup.
  const hashed = createHash("sha256").update("providia-demo:" + password).digest("hex");
  const created = await admin.auth.admin.createUser({ email, password: hashed, email_confirm: true });
  if (!created.data.user || created.error) throw new Error("Synthetic fixture account creation failed");

  const course = JSON.parse(readFileSync("content/courses/_drafts/verify-one-scholarship-deadline.json", "utf8")) as {
    slug: string; modules: { lessons: { id: string; checkpoint: { answer: number; choices: string[] }[] }[] }[];
  };
  const lessons = course.modules.flatMap((module) => module.lessons);
  const first = lessons[0];
  const coursePath = "/learn/" + course.slug;
  const progressPath = "/api/learn/progress?slug=" + course.slug;

  try {
    // Fixture-only data setup via real signup authority. Browser must independently sign in.
    const signed = await auth.auth.signInWithPassword({ email, password: hashed });
    const token = signed.data.session?.access_token;
    if (!token || signed.error) throw new Error("Could not prepare synthetic signup completion");
    const completion = await fetch(app + "/api/profile/signup-completion", {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ country: "NG", countrySource: "manual", terms: true, termsVersion: SIGNUP_TERMS_VERSION }),
      redirect: "error",
    });
    expect(completion.status).toBe(200);
    expect((await page.request.get(progressPath)).status()).toBe(401);

    // The second step of the real email/password UI, with a known synthetic email.
    const login = "/login/password?email=" + encodeURIComponent(email) + "&next=" + encodeURIComponent(coursePath);
    expect((await page.goto(login))?.ok()).toBe(true);
    await expect(page.getByRole("heading", { name: "Enter your password" })).toBeVisible();
    await page.getByLabel("Password", { exact: true }).fill(password);
    const authRequest = page.waitForResponse((r) => r.url().startsWith(db + "/auth/v1/token") && r.request().method() === "POST");
    await page.getByTestId("login-submit").click();
    expect((await authRequest).status()).toBe(200);
    // Test cookie recognition on an actual navigation, not a mocked client store.
    await expect.poll(async () => (await page.request.get(progressPath)).status()).toBe(200);
    await page.goto(coursePath);
    const enrollment = page.waitForResponse((r) => r.url() === app + "/api/learn/progress" && r.request().method() === "POST");
    await page.getByRole("button", { name: "Start the course", exact: true }).click();
    expect((await enrollment).status()).toBe(303);
    await expect(page).toHaveURL(new RegExp(coursePath + "/" + first.id + "$"));
    await page.goto(coursePath);
    await expect(page.getByRole("heading", { name: "Your progress" })).toBeVisible();
    await expect(page.getByRole("progressbar", { name: "0 of " + lessons.length + " lessons passed" })).toBeVisible();

    await page.goto(coursePath + "/" + first.id);
    const checkpoint = page.locator("#checkpoint");
    for (let i = 0; i < first.checkpoint.length; i++) {
      const q = first.checkpoint[i];
      await checkpoint.locator("input[name=q" + i + "][value='" + ((q.answer + 1) % q.choices.length) + "']").check();
    }
    const redirectedDoc = page.waitForResponse((r) => r.request().isNavigationRequest() && r.request().method() === "GET" &&
      new URL(r.url()).pathname === coursePath + "/" + first.id && new URL(r.url()).searchParams.get("checked") === "1");
    let post = page.waitForResponse((r) => r.url() === app + "/api/learn/progress" && r.request().method() === "POST");
    await checkpoint.getByRole("button", { name: "Check my answers", exact: true }).click();
    const failedPost = await post;
    expect(failedPost.status()).toBe(303);
    const submitted = new URLSearchParams(failedPost.request().postData() ?? "");
    expect(submitted.get("action")).toBe("checkpoint");
    expect(submitted.get("lessonId")).toBe(first.id);
    expect(submitted.get("q0")).toBe(String((first.checkpoint[0].answer + 1) % first.checkpoint[0].choices.length));
    const failedRedirect = new URL(await failedPost.headerValue("location") ?? "/", app);
    expect(failedRedirect.pathname + failedRedirect.search + failedRedirect.hash).toBe(coursePath + "/" + first.id + "?checked=1#checkpoint");
    await expect(page).toHaveURL(failedRedirect.href);
    const diag = await page.request.get(failedRedirect.pathname + failedRedirect.search);
    const html = await diag.text();
    const flags = {
      status: diag.status(),
      hasNotPassed: html.includes("Not passed yet"),
      hasCheckpoint: html.includes('id="checkpoint"'),
      hasSignedOut: html.includes("Sign in to track this"),
      hasOff: html.includes("Progress tracking is not available here"),
      hasError: html.includes("Application error") || html.includes("Internal Server Error"),
      hasUnavailable: html.includes("Your progress is temporarily unavailable"),
    };
    console.log("Anonymous-free lesson response facts", flags);
    expect(diag.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pin the applicant route and cycle");
    const failedStatus = await page.request.get(progressPath);
    expect(failedStatus.status()).toBe(200);
    expect((await failedStatus.json()).progress.states[first.id]).toBe("attempted");
    const doc = await redirectedDoc;
    expect(doc.status()).toBe(200);
    const originalDoc = await doc.text();
    const inServerVisibleText = (str: string, phrase: RegExp) => phrase.test(str
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
      .replace(/<!--[^]*?-->/g, "")
      .replace(/<[^>]+>/g, " "));
    const rendered = await checkpoint.innerText();
    console.log("Native redirected document facts", {
      originalDocumentHasFeedback: inServerVisibleText(originalDoc, /Not passed yet/),
      explicitGetHasFeedback: inServerVisibleText(html, /Not passed yet/),
      browserDomHasFeedback: rendered.includes("Not passed yet"),
      browserDomShowsRetry: rendered.includes("Check my answers again"),
      browserDomShowsFirstAttempt: /Check my answers(?! again)/.test(rendered),
      browserDomShowsSignIn: rendered.includes("Sign in to track this"),
    });
    if (!rendered.includes("Not passed yet")) {
      await page.reload();
      const afterReload = await checkpoint.innerText();
      console.log("Reload diagnostic only", {
        reloadHasFeedback: afterReload.includes("Not passed yet"),
        reloadHasRetry: afterReload.includes("Check my answers again"),
      });
    }
    expect(rendered, "Native navigation must show the scored feedback without a manual refresh").toContain("Not passed yet");
    await expect(checkpoint.getByText(/Not passed yet/)).toBeVisible();
    for (let i = 0; i < first.checkpoint.length; i++) {
      await checkpoint.locator("input[name=q" + i + "][value='" + first.checkpoint[i].answer + "']").check();
    }
    post = page.waitForResponse((r) => r.url() === app + "/api/learn/progress" && r.request().method() === "POST");
    await checkpoint.getByRole("button", { name: "Check my answers again", exact: true }).click();
    expect((await post).status()).toBe(303);
    await expect(checkpoint.getByText(/Checkpoint passed/)).toBeVisible();
    await page.reload();
    await expect(checkpoint.getByText(/Checkpoint passed/)).toBeVisible();
    const tracked = await page.request.get(progressPath);
    expect(tracked.status()).toBe(200);
    const body = await tracked.json();
    expect(body.progress.lessonsPassed).toBe(1);
    expect(body.completion.complete).toBe(false);

    const stranger = await browser.newContext({ baseURL: app, serviceWorkers: "block" });
    try {
      await addFence(stranger);
      expect((await stranger.request.get(progressPath)).status()).toBe(401);
      const visitor = await stranger.newPage();
      await visitor.goto(coursePath + "/" + first.id);
      await expect(visitor.locator("#checkpoint form")).toHaveCount(0);
      await expect(visitor.getByText(/Checkpoint passed/)).toHaveCount(0);
    } finally {
      await stranger.close();
    }
  } finally {
    await admin.auth.admin.deleteUser(created.data.user.id);
  }
});
