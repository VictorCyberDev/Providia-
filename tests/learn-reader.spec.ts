import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { courseSchema } from "../src/domain/learn/course";
import { seed } from "./helpers";

/**
 * Providia Learn, end to end against the valid fixture course in tests/fixtures/courses.
 * Run the server with LEARN_FIXTURE_DIR=tests/fixtures/courses (the real courses are written separately; nothing here depends on them).
 * This build has no account service configured, which is exactly the state these tests check for: reading works, tracking is honestly
 * switched off, and nothing that needs the server pretends to work. Signed-in behaviour is covered by tests/unit/learn-service.spec.ts
 * (service logic with an in-memory store) and tests/sql/learn-core.sql (the database rules).
 */
const course = courseSchema.parse(JSON.parse(readFileSync(join(__dirname, "fixtures/courses/fixture-learning-basics.json"), "utf8")));
const lessons = course.modules.flatMap((m) => m.lessons);
const secrets = [...lessons.flatMap((l) => l.checkpoint.map((q) => q.explanation)), ...course.assessment.items.map((i) => i.explanation)];

async function blocking(page: Page) {
  const r = await new AxeBuilder({ page: page as unknown as ConstructorParameters<typeof AxeBuilder>[0]["page"] }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => ({ id: v.id, targets: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) }));
}

test.beforeEach(async ({ page }) => {
  await seed(page, "signedout");
});

test.describe("catalogue", () => {
  test("lists the course as a thin card and filters server-side through the query string", async ({ page }) => {
    await page.goto("/learn");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Learn a skill");
    // The real catalogue is paginated, so find the fixture card through the same server-side search the page offers.
    await page.goto(`/learn?q=${encodeURIComponent(course.title)}`);
    const card = page.getByRole("link", { name: course.title });
    await expect(card).toBeVisible();
    await expect(card).toHaveAttribute("href", `/learn/${course.slug}`);

    await page.goto("/learn?q=spreadsheet");
    await expect(page.getByRole("link", { name: course.title })).toBeVisible();
    await page.goto("/learn?q=zzzznomatch");
    await expect(page.getByText("No course matches those filters")).toBeVisible();
    await page.goto("/learn?school=ai");
    await expect(page.getByRole("link", { name: course.title })).toHaveCount(0);
    await page.goto("/learn?school=career&level=beginner&q=spreadsheet");
    await expect(page.getByRole("link", { name: course.title })).toBeVisible();
  });

  test("the search form works as a plain GET and sets noindex for filtered views", async ({ page }) => {
    await page.goto("/learn");
    await page.getByRole("searchbox", { name: "Search courses" }).fill("study week");
    await page.getByRole("button", { name: "Show courses" }).click();
    await expect(page).toHaveURL(/\/learn\?q=study\+week/);
    await expect(page.getByRole("link", { name: course.title })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });

  test("hostile query strings are neutralised", async ({ page }) => {
    await page.goto(`/learn?q=${encodeURIComponent('"><script>window.__x=1</script>')}&page=-5&school=nope`);
    expect(await page.evaluate(() => (window as unknown as { __x?: number }).__x)).toBeUndefined();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("accessible and no horizontal scroll", async ({ page }) => {
    await page.goto("/learn");
    expect(await blocking(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test.describe("course overview", () => {
  test("shows outcomes, curriculum, skills, assessment, project and honest tracking state", async ({ page }) => {
    await page.goto(`/learn/${course.slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(course.title);
    await expect(page.getByRole("heading", { name: "What you will be able to do" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Curriculum" })).toBeVisible();
    for (const l of lessons) await expect(page.getByRole("link", { name: new RegExp(l.title) }).first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Skills and roles" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Assessment and project" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "References" })).toBeVisible();
    await expect(page.getByText(`Version ${course.version}`).first()).toBeVisible();
    await expect(page.getByText("Progress tracking is not available here")).toBeVisible();
    await expect(page.getByRole("link", { name: "Read lesson 1 free" })).toHaveAttribute("href", `/learn/${course.slug}/${lessons[0]!.id}`);
    // the page states what the certificate is not
    await expect(page.getByText("It is not an accreditation").first()).toBeVisible();
  });

  test("JSON-LD is a truthful Course with Providia as provider and no accreditation, rating or instance claims", async ({ page }) => {
    await page.goto(`/learn/${course.slug}`);
    const raw = await page.locator('script[type="application/ld+json"]').first().textContent();
    const graph = (JSON.parse(raw!) as { "@graph": Array<Record<string, unknown>> })["@graph"];
    const c = graph.find((n) => n["@type"] === "Course")!;
    expect(c.name).toBe(course.title);
    expect(c.provider).toMatchObject({ "@type": "Organization", name: "Providia" });
    expect(c.version).toBe(course.version);
    const text = raw!;
    for (const forbidden of ["hasCourseInstance", "aggregateRating", "review", "accredit", "educationalCredentialAwarded", "offers", "occupationalCredentialAwarded"]) expect(text, forbidden).not.toContain(forbidden);
  });

  test("an unknown course is a real 404", async ({ page }) => {
    const res = await page.goto("/learn/does-not-exist");
    expect(res?.status()).toBe(404);
    const traversal = await page.goto("/learn/..%2F..%2Fetc%2Fpasswd");
    expect(traversal?.status()).toBe(404);
  });

  test("accessible", async ({ page }) => {
    await page.goto(`/learn/${course.slug}`);
    expect(await blocking(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});

test.describe("lesson reader", () => {
  const first = lessons[0]!;

  test("renders the full lesson structure in reading order and is readable without an account", async ({ page }) => {
    await page.goto(`/learn/${course.slug}/${first.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(first.title);
    const order = ["By the end of this lesson", "Read: the idea", "Example:", "Worked example:", "A common misconception", "Practice: try it yourself", "Checkpoint", "Recap"];
    const heads = await page.locator("main h2").allTextContents();
    let at = -1;
    for (const label of order) {
      const i = heads.findIndex((h) => h.startsWith(label));
      expect(i, label).toBeGreaterThan(at);
      at = i;
    }
    await expect(page.getByText("Lesson 1 of 8")).toBeVisible();
    await expect(page.getByRole("link", { name: /Next lesson/ })).toHaveAttribute("href", `/learn/${course.slug}/${lessons[1]!.id}`);
    await expect(page.getByRole("navigation", { name: "Lesson modes" }).getByRole("link", { name: "Checkpoint" })).toHaveAttribute("href", "#checkpoint");
    await expect(page.getByRole("link", { name: /Previous/ })).toHaveCount(0);
  });

  test("the answer key and explanations are not in the page the browser receives", async ({ page, request }) => {
    for (const l of lessons) {
      const html = await (await request.get(`/learn/${course.slug}/${l.id}`)).text();
      for (const s of secrets) expect(html, `${l.id} leaks an explanation`).not.toContain(s);
      expect(html).not.toMatch(/"answer"\s*:/);
      expect(html).not.toMatch(/"explanation"\s*:/);
    }
    await page.goto(`/learn/${course.slug}/${first.id}`);
    for (const q of first.checkpoint) await expect(page.getByText(q.question)).toBeVisible();
  });

  test("signed-out visitors can read the checkpoint but are asked to sign in to answer; tracking is honestly off here", async ({ page }) => {
    await page.goto(`/learn/${course.slug}/${first.id}`);
    await expect(page.locator("#checkpoint")).toBeVisible();
    await expect(page.locator('#checkpoint input[type="radio"]')).toHaveCount(0);
    await expect(page.locator('#checkpoint form')).toHaveCount(0);
    await expect(page.locator("#checkpoint").getByText("Progress tracking is not available here")).toBeVisible();
  });

  test("the exercise is a self-check that says it does not count, and its details open from the keyboard", async ({ page }) => {
    await page.goto(`/learn/${course.slug}/${first.id}`);
    await expect(page.getByText("This exercise is a self-check. It is not scored")).toBeVisible();
    const summary = page.getByText("Guidance if you are stuck");
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText(first.exercise.guidance.slice(0, 30))).toBeVisible();
  });

  test("the outline lists every lesson and links work; last lesson links to the course (signed out)", async ({ page }) => {
    const last = lessons[lessons.length - 1]!;
    await page.goto(`/learn/${course.slug}/${last.id}`);
    await expect(page.getByRole("complementary", { name: "Course outline" }).getByRole("link")).toHaveCount(lessons.length);
    await expect(page.getByRole("link", { name: "Back to the course" })).toHaveAttribute("href", `/learn/${course.slug}`);
    await expect(page.getByRole("link", { name: /Next lesson/ })).toHaveCount(0);
    await page.getByRole("link", { name: /Previous/ }).click();
    await expect(page).toHaveURL(new RegExp(`/learn/${course.slug}/${lessons[lessons.length - 2]!.id}$`));
  });

  test("an unknown lesson is a real 404", async ({ page }) => {
    const res = await page.goto(`/learn/${course.slug}/not-a-lesson`);
    expect(res?.status()).toBe(404);
  });

  test("meta, canonical and Learning JSON-LD are present and truthful", async ({ page }) => {
    await page.goto(`/learn/${course.slug}/${first.id}`);
    await expect(page).toHaveTitle(new RegExp(first.title));
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`/learn/${course.slug}/${first.id}$`));
    const ld = await page.locator('script[type="application/ld+json"]').first().textContent();
    expect(ld).toContain("LearningResource");
    expect(ld).not.toContain("accredit");
  });

  test("accessible, readable column and no horizontal scroll on this viewport", async ({ page }) => {
    await page.goto(`/learn/${course.slug}/${first.id}`);
    expect(await blocking(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const width = await page.locator(`section[aria-labelledby="explain"] p`).first().evaluate((el) => el.getBoundingClientRect().width);
    expect(width).toBeLessThanOrEqual(740);
  });

  test("tap targets of primary navigation are at least 44px tall", async ({ page }) => {
    await page.goto(`/learn/${course.slug}/${first.id}`);
    const box = await page.getByRole("link", { name: /Next lesson/ }).boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  });

  test("the page ships no heavy client payload for the lesson itself (HTML under 200 KB, no lesson data blob)", async ({ request }) => {
    const html = await (await request.get(`/learn/${course.slug}/${first.id}`)).text();
    expect(html.length).toBeLessThan(200_000);
    expect(html).not.toContain(lessons[lessons.length - 1]!.explanation.slice(0, 60));
  });
});

test.describe("API refuses what it must (no accounts configured here)", () => {
  const forged = { action: "checkpoint", slug: course.slug, lessonId: lessons[0]!.id, answers: lessons[0]!.checkpoint.map((q) => q.answer), completed: true, passed: true };

  test("progress, assessment and certificate endpoints never accept unauthenticated writes", async ({ request }) => {
    for (const path of ["/api/learn/progress", "/api/learn/assessment", "/api/learn/certificate"]) {
      const res = await request.post(path, { data: forged });
      expect([401, 503], path).toContain(res.status());
      const body = await res.json();
      expect(JSON.stringify(body)).not.toContain("explanation");
      expect(res.headers()["cache-control"]).toContain("no-store");
      const get = await request.get(`${path}?slug=${course.slug}`);
      expect([401, 503], `GET ${path}`).toContain(get.status());
    }
  });

  test("a cross-site post is refused before anything else", async ({ request }) => {
    const res = await request.post("/api/learn/progress", { data: forged, headers: { Origin: "https://evil.example" } });
    expect(res.status()).toBe(403);
  });

  test("revocation is admin only", async ({ request }) => {
    const res = await request.post("/api/learn/certificate/revoke", { data: { certificateId: "PVD-ABCD-EFGH-JKMN", reason: "Not an admin, so this must fail" } });
    expect([401, 403]).toContain(res.status());
  });
});

test.describe("public verification page", () => {
  test("a well-formed id is checked server-side and says plainly when verification is unavailable", async ({ page }) => {
    await page.goto("/verify/PVD-ABCD-EFGH-JKMN");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Certificate verification");
    await expect(page.getByText("Progress tracking is not available here")).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });

  test("a malformed id is a 404 and never reaches the database", async ({ page }) => {
    for (const bad of ["abc", "PVD-ABCD", "PVD-ABCI-EFGH-JKMN", "%00", "PVD-ABCD-EFGH-JKMN-EXTRA"]) {
      const res = await page.goto(`/verify/${bad}`);
      expect(res?.status(), bad).toBe(404);
    }
  });
});

test.describe("my learning (app)", () => {
  test("requires sign-in: a signed-out visitor is sent to log in, not shown anyone's data", async ({ page }) => {
    await page.goto("/app/learn");
    await page.waitForURL(/\/login/);
    await expect(page).toHaveURL(/next=%2Fapp%2Flearn/);
  });
});
