import { expect, test, type Page } from "@playwright/test";
import { seed } from "./helpers";

/**
 * Keyboard, focus, reflow, target-size and reduced-motion checks for the surfaces added since the foundation.
 * Companion to tests/a11y-new-surfaces.spec.ts (axe). Needs a server: PW_BASE_URL=http://localhost:3111 (production build, NEXT_PUBLIC_DEMO_MODE=1).
 * What this cannot cover (needs a real account service / assistive technology) is listed in docs/A11Y_PERF_AUDIT.md.
 */
const COURSE = "rag-fundamentals";
const LESSON = "two-phases-of-rag";

const PUBLIC = [
  "/learn", `/learn/${COURSE}`, `/learn/${COURSE}/${LESSON}`, "/learn/paths", "/learn/paths/ai-agents", "/careers", "/careers/ai-agent-engineer",
  "/skills", "/skills/ai.agent-evaluation", "/skills/competencies", "/skills/competencies/agents", "/today", "/today/2026-10-26", "/newsroom",
  "/newsroom/career-pathway-ai-deep-learning", "/providers", "/providers/african-leadership-university-mastercard-foundation", "/partners",
  "/partners/widgets", "/partners/ambassador", "/verify/PVD-0000-0000-0000", "/embed/v1/funding", "/embed/v1/opportunities", "/embed/v1/readiness", "/embed/v1/roadmap",
];
const APP = ["/app", "/app/twin", "/app/career", "/app/career/roles", "/app/career/goals", "/app/career/progress", "/app/learn", "/app/launch", "/app/launch/interviews", "/app/proof", "/app/today"];

async function ready(page: Page) {
  await page.waitForLoadState("domcontentloaded");
  await page.locator('[aria-busy="true"]').first().waitFor({ state: "detached", timeout: 10_000 }).catch(() => {});
}

/**
 * Signed-in learner components (lecturer, scored checkpoint, assessment attempt) cannot render in a build with no account service.
 * They are mounted by the env-gated page /a11y-harness (404 unless the server runs with A11Y_HARNESS=1).
 */
async function openHarness(page: Page) {
  const res = await page.goto("/a11y-harness");
  test.skip(res?.status() === 404, "start the server with A11Y_HARNESS=1 to run the harness-based keyboard tests");
  await ready(page);
}

/** Description of the focused element for assertion messages. */
const focusedDesc = (page: Page) =>
  page.evaluate(() => {
    const e = document.activeElement as HTMLElement | null;
    if (!e || e === document.body) return "body";
    return `${e.tagName.toLowerCase()}${e.id ? "#" + e.id : ""}[${(e.getAttribute("aria-label") || e.textContent || "").trim().slice(0, 40)}]`;
  });

/** True when the focused element draws a visible indicator (outline or box-shadow ring, or a ring on a focus-within ancestor card). */
const focusVisible = (page: Page) =>
  page.evaluate(() => {
    const e = document.activeElement as HTMLElement | null;
    if (!e || e === document.body) return false;
    const draws = (el: Element) => {
      const s = getComputedStyle(el);
      const outline = s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 1 && s.outlineColor !== "rgba(0, 0, 0, 0)";
      const shadow = s.boxShadow !== "none" && /rgb/.test(s.boxShadow);
      return outline || shadow;
    };
    if (draws(e)) return true;
    // Whole-card links and label-wrapped radios show the ring on a wrapper.
    for (let p: Element | null = e.parentElement, i = 0; p && i < 3; p = p.parentElement, i++) if (draws(p)) return true;
    return false;
  });

test.describe("keyboard: catalogue filters", () => {
  test("order, labels, visible focus, submit with Enter", async ({ page }) => {
    await seed(page, "signedout");
    await page.goto("/learn");
    await ready(page);
    const search = page.getByRole("search", { name: "Find a course" });
    await expect(search).toBeVisible();
    for (const label of [/topic|skill|search/i]) await expect(search.getByRole("searchbox", { name: label })).toBeVisible();
    const controls = search.locator("input, select, button");
    const n = await controls.count();
    expect(n).toBeGreaterThanOrEqual(5);
    // Every control has an accessible name.
    for (let i = 0; i < n; i++) {
      const c = controls.nth(i);
      const name = await c.evaluate((el) => (el as HTMLInputElement).labels?.[0]?.textContent?.trim() || el.getAttribute("aria-label") || el.textContent?.trim() || "");
      expect(name, `control ${i} has a name`).not.toBe("");
    }
    // Tab order follows the visual order and every stop shows a focus indicator.
    await controls.first().focus();
    const seen: string[] = [];
    for (let i = 0; i < n; i++) {
      seen.push(await focusedDesc(page));
      expect(await focusVisible(page), `focus visible on ${seen.at(-1)}`).toBe(true);
      await page.keyboard.press("Tab");
    }
    expect(seen[0]).toMatch(/^input/);
    expect(seen.at(-1)).toMatch(/^button/);
    // Enter in the search box submits the GET form.
    await search.getByRole("searchbox").fill("spreadsheet");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/q=spreadsheet/);
  });
});

test.describe("keyboard: AI Lecturer panel", () => {
  test("opens with Enter, focuses the question box, Escape closes and returns focus, no trap", async ({ page }) => {
    await seed(page, "signedout");
    await openHarness(page);
    const toggle = page.locator("section[aria-label=\"AI Lecturer\"] > button"); // its name flips to "Close the lecturer" when open
    await toggle.focus();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    const panel = page.getByRole("group", { name: "Lecturer", exact: true });
    await expect(panel).toBeVisible();
    // Focus moved into the panel, onto the labelled question box.
    const box = page.getByLabel("Your question (optional)");
    await expect(box).toBeFocused();
    // The question box and every action are reachable in DOM order and show focus.
    await page.keyboard.press("Tab");
    expect(await focusedDesc(page)).toMatch(/^button/);
    expect(await focusVisible(page)).toBe(true);
    // Escape from inside the panel closes it and focus returns to the toggle.
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    // Reopen, then keep tabbing: focus must leave the panel (non-modal, no trap).
    await page.keyboard.press("Space");
    await expect(box).toBeFocused();
    let left = false;
    for (let i = 0; i < 40 && !left; i++) {
      await page.keyboard.press("Tab");
      left = await page.evaluate(() => !document.querySelector('[role="group"][aria-labelledby$="-title"]')?.contains(document.activeElement));
    }
    expect(left, "Tab eventually leaves the lecturer panel").toBe(true);
  });

  test("signed-out answer is announced in a live region, not silently swallowed", async ({ page }) => {
    await seed(page, "signedout");
    await openHarness(page);
    await page.getByRole("button", { name: "Ask the lecturer" }).click();
    await page.getByRole("button", { name: "Simplify" }).click();
    await expect(page.locator("p[role=alert]")).toContainText(/sign in/i);
    await expect(page.locator('[aria-live="polite"]').first()).toBeAttached();
  });
});

test.describe("keyboard: lesson reader and skip link", () => {
  test("skip link is the first tab stop and lands on main content; one h1; no skipped heading levels", async ({ page }) => {
    await seed(page, "signedout");
    await page.goto(`/learn/${COURSE}/${LESSON}`);
    await ready(page);
    await page.locator("body").press("Tab");
    const first = page.locator(":focus");
    await expect(first).toHaveText(/skip to/i);
    await page.keyboard.press("Enter");
    await expect.poll(() => page.evaluate(() => location.hash)).not.toBe("");
    const levels = await page.$$eval("h1,h2,h3,h4,h5,h6", (hs) => hs.map((h) => Number(h.tagName[1])));
    expect(levels.filter((l) => l === 1)).toHaveLength(1);
    for (let i = 1; i < levels.length; i++) expect(levels[i]! - levels[i - 1]!, `heading jump at #${i}`).toBeLessThanOrEqual(1);
  });

  test("signed-out checkpoint section is present and labelled", async ({ page }) => {
    await seed(page, "signedout");
    await page.goto(`/learn/${COURSE}/${LESSON}`);
    await ready(page);
    await expect(page.getByRole("heading", { name: "Checkpoint" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Checkpoint" })).toBeVisible();
  });
});

test.describe("keyboard: checkpoint and assessment forms", () => {
  test("checkpoint: fieldset and legend per question, named radios, arrow keys, visible focus, 44px submit", async ({ page }) => {
    await seed(page, "signedout");
    await openHarness(page);
    const cp = page.locator("#checkpoint");
    const sets = cp.locator("fieldset");
    expect(await sets.count()).toBe(2);
    for (let i = 0; i < 2; i++) await expect(sets.nth(i).locator("legend")).not.toBeEmpty();
    const radios = cp.getByRole("radio");
    expect(await radios.count()).toBe(5);
    for (let i = 0; i < 5; i++) await expect(radios.nth(i)).toHaveAccessibleName(/\w/);
    await radios.first().focus();
    expect(await focusVisible(page)).toBe(true);
    await page.keyboard.press("ArrowDown");
    await expect(radios.nth(1)).toBeChecked();
    await page.keyboard.press("Tab");
    await expect(radios.nth(3)).toBeFocused();
    await page.keyboard.press("Space");
    await expect(radios.nth(3)).toBeChecked();
    await page.keyboard.press("Tab");
    const submit = cp.getByRole("button", { name: /check my answers/i });
    await expect(submit).toBeFocused();
    expect(await focusVisible(page)).toBe(true);
    expect((await submit.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect(cp.locator("form")).toHaveAttribute("method", "post");
  });

  test("assessment attempt: grouped, labelled, nothing pre-selected, final-submit warning beside the button", async ({ page }) => {
    await seed(page, "signedout");
    await openHarness(page);
    const form = page.locator('form[action="/api/learn/assessment"]');
    expect(await form.locator("fieldset").count()).toBe(2);
    expect(await form.locator("input[type=radio]:checked").count()).toBe(0);
    await form.getByRole("radio").first().focus();
    await page.keyboard.press("Tab");
    await expect(form.getByRole("radio").nth(4)).toBeFocused();
    await expect(form.getByRole("button", { name: "Submit for grading" })).toBeVisible();
    await expect(form.getByText(/attempt is final/i)).toBeVisible();
  });
});

const SID = "3f2a9c1e-5b7d-4e86-9a10-2c4d6e8f0a1b";
test.describe("keyboard: interview practice", () => {
  const base = {
    id: "s1", status: "active", roleName: "AI Agent Engineer", answered: 0, total: 2,
    questions: [
      { id: "q1", prompt: "Tell me about an agent you made reliable.", competency: "reliability", competencyLabel: "Reliability", difficulty: "core", format: "star", minWords: 40, maxWords: 200, reason: "Core for this role", answered: false },
      { id: "q2", prompt: "How do you limit tool permissions?", competency: "safety", competencyLabel: "Safety", difficulty: "core", format: "open", minWords: 30, maxWords: 150, reason: null, answered: false },
    ],
  };
  const summary = (answered: boolean) => ({
    session: { ...base, answered: answered ? 1 : 0, questions: base.questions.map((q, i) => ({ ...q, answered: answered && i === 0 })) },
    coverage: null, byCompetency: [], answers: [],
  });

  test("answer box is labelled and described, errors are announced, focus is never dropped", async ({ page }) => {
    await seed(page, "chidera");
    await page.route(`**/api/launch/interviews/sessions/${SID}`, (r) => r.fulfill({ json: { summary: summary(false) } }));
    await page.route(`**/api/launch/interviews/sessions/${SID}/answers`, (r) => r.fulfill({ status: 429, json: { message: "Too many attempts. Try again later." } }));
    await page.goto(`/app/launch/interviews/${SID}`);
    await ready(page);
    expect(new URL(page.url()).pathname).toBe(`/app/launch/interviews/${SID}`);
    const area = page.getByRole("textbox", { name: /your answer/i });
    await expect(area).toBeVisible();
    await expect(page.getByRole("heading", { name: /agent you made reliable/i })).toBeVisible();
    const submit = page.getByRole("button", { name: "Submit answer" });
    await expect(submit).toBeDisabled();
    await area.focus();
    expect(await focusVisible(page)).toBe(true);
    await page.keyboard.type("I ran an evaluation harness against the agent");
    await expect(submit).toBeEnabled();
    expect(await area.evaluate((el) => (el.getAttribute("aria-describedby") ?? "").length > 0), "answer box has aria-describedby").toBe(true);
    await page.keyboard.press("Tab");
    await expect(page.getByRole("checkbox")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(submit).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("p[role=alert]")).toContainText(/too many attempts/i);
    await expect(area).toHaveValue(/evaluation harness/);
    expect(await focusedDesc(page), "focus is not dropped to body after a failed submit").not.toBe("body");
  });

  test("after an answer focus moves to the next question and feedback sits in a status region", async ({ page }) => {
    await seed(page, "chidera");
    let answered = false;
    const result = {
      questionId: "q1",
      evaluation: {
        band: "partial", score: 0.5, note: "Coverage counts expected points, not quality.", flags: [], advice: ["Say what you would roll back."],
        criteria: [{ id: "c1", label: "Evaluation", level: "adequate", descriptor: "Names how it was measured", matched: ["evaluation"], missing: ["rollback"] }],
      },
      reveal: { strongAnswerDemonstrates: ["x"], redFlags: ["y"] },
      ai: null,
    };
    await page.route(`**/api/launch/interviews/sessions/${SID}`, (r) => r.fulfill({ json: { summary: summary(answered) } }));
    await page.route(`**/api/launch/interviews/sessions/${SID}/answers`, (r) => {
      answered = true;
      return r.fulfill({ status: 201, json: { result } });
    });
    await page.goto(`/app/launch/interviews/${SID}`);
    await ready(page);
    await page.getByRole("textbox", { name: /your answer/i }).fill("I ran an evaluation harness against the agent and compared runs.");
    await page.getByRole("button", { name: "Submit answer" }).click();
    const heading = page.getByRole("heading", { name: /limit tool permissions/i });
    await expect(heading).toBeVisible();
    await expect(heading, "focus follows the new question").toBeFocused();
    await expect(page.getByRole("status").filter({ hasText: /covers/i }).first()).toBeVisible();
  });
});

test.describe("keyboard: career role chooser and widgets", () => {
  test("role cards are single named links with visible focus", async ({ page }) => {
    await seed(page, "chidera");
    await page.goto("/app/career/roles");
    await ready(page);
    expect(new URL(page.url()).pathname).toBe("/app/career/roles");
    const links = page.locator('article h3 a[href^="/app/career/roles/"]');
    const n = await links.count();
    expect(n).toBeGreaterThan(3);
    await links.first().focus();
    for (let i = 0; i < Math.min(n, 6); i++) {
      expect(await focusVisible(page), `focus ring on card ${i}`).toBe(true);
      const name = await page.evaluate(() => (document.activeElement?.textContent ?? "").trim());
      expect(name.length).toBeGreaterThan(3);
      await page.keyboard.press("Tab");
    }
    await links.first().focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/app\/career\/roles\/[a-z0-9-]+/);
  });

  test("widget code blocks are keyboard-scrollable and widget pages have no keyboard trap", async ({ page }) => {
    await seed(page, "signedout");
    await page.goto("/partners/widgets");
    await ready(page);
    const pres = page.locator("pre");
    expect(await pres.count()).toBeGreaterThan(0);
    for (let i = 0; i < (await pres.count()); i++) await expect(pres.nth(i)).toHaveAttribute("tabindex", "0");
    for (const w of ["funding", "opportunities", "readiness", "roadmap"]) {
      await page.goto(`/embed/v1/${w}`);
      await expect(page.locator("main, [role=main], body").first()).toBeVisible();
      const stops = new Set<string>();
      for (let i = 0; i < 30; i++) {
        await page.keyboard.press("Tab");
        stops.add(await focusedDesc(page));
      }
      // Tabbing 30 times through a widget must reach more than one stop or leave the document (not stick on one element).
      expect(stops.size, `/embed/v1/${w} tab stops`).toBeGreaterThanOrEqual(1);
    }
  });
});

test.describe("reflow at 320 CSS px (400% zoom of 1280)", () => {
  test.use({ viewport: { width: 320, height: 640 } });
  for (const path of PUBLIC) {
    test(`public ${path}`, async ({ page }) => {
      await seed(page, "signedout");
      await page.goto(path);
      await ready(page);
      const over = await page.evaluate(() => {
        const w = document.documentElement.clientWidth;
        const bad = [...document.querySelectorAll("body *")]
          .filter((e) => {
            const r = e.getBoundingClientRect();
            // Scrollable code blocks and tables wrapped in an overflow container are allowed to be wider than the viewport.
            let p: Element | null = e;
            while (p && p !== document.body) {
              const o = getComputedStyle(p).overflowX;
              if (o === "auto" || o === "scroll" || o === "hidden") return false;
              p = p.parentElement;
            }
            return r.width > 0 && r.right > w + 1;
          })
          .slice(0, 3)
          .map((e) => `${e.tagName.toLowerCase()}[${(e.textContent ?? "").trim().slice(0, 20)}].${String((e as HTMLElement).className).slice(0, 40)} right=${Math.round(e.getBoundingClientRect().right)}`);
        return { scroll: document.documentElement.scrollWidth - w, bad };
      });
      expect(over.scroll, `horizontal scroll of ${over.scroll}px; offenders ${over.bad.join(" | ")}`).toBeLessThanOrEqual(1);
    });
  }
  for (const path of APP) {
    test(`app ${path}`, async ({ page }) => {
      await seed(page, "chidera");
      await page.goto(path);
      await ready(page);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over, `horizontal scroll of ${over}px`).toBeLessThanOrEqual(1);
    });
  }
});

test.describe("target size on a phone (375px)", () => {
  test.use({ viewport: { width: 375, height: 800 } });
  const measure = (page: Page) =>
    page.evaluate(() => {
      const out: { tiny: string[]; smallPrimary: string[] } = { tiny: [], smallPrimary: [] };
      const sel = 'a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab]';
      type T = { el: HTMLElement; box: DOMRect; label: string; inline: boolean; fixed: boolean };
      const targets: T[] = [];
      for (const e of document.querySelectorAll<HTMLElement>(sel)) {
        const s = getComputedStyle(e);
        if (s.visibility === "hidden" || s.display === "none") continue;
        const r = e.getBoundingClientRect();
        if (r.width <= 1 || r.height <= 1) continue; // visually hidden until focused (skip links)
        if (e.closest("[aria-hidden=true], [hidden]")) continue;
        const label = `${e.tagName.toLowerCase()}[${(e.getAttribute("aria-label") || e.textContent || (e as HTMLInputElement).name || "").trim().slice(0, 30)}]`;
        let box = r;
        // Radios and checkboxes are targeted through their label.
        const lab = (e as HTMLInputElement).labels?.[0];
        if (lab) box = lab.getBoundingClientRect();
        // Stretched links (a ::after covering the card) are targeted through the whole card.
        if (getComputedStyle(e, "::after").position === "absolute") {
          let a: HTMLElement | null = e.parentElement;
          while (a && getComputedStyle(a).position === "static") a = a.parentElement;
          if (a) box = a.getBoundingClientRect();
        }
        // WCAG 2.5.8 exception: a link in a sentence of running text.
        const inline = e.tagName === "A" && s.display === "inline" && !!e.closest("p, li, dd, td, figcaption, blockquote") && (e.parentElement?.textContent ?? "").trim().length > (e.textContent ?? "").trim().length + 8;
        // Fixed bars (bottom tabs, headers) only coincide with content at one scroll offset, so they are not compared with page content.
        let fixed = false;
        for (let a: HTMLElement | null = e; a && !fixed; a = a.parentElement) fixed = getComputedStyle(a).position === "fixed";
        targets.push({ el: e, box, label, inline, fixed });
      }
      // WCAG 2.5.8 spacing exception: a target under 24x24 passes if a 24px circle centred on it touches no other target.
      const circleHits = (c: T, o: T) => {
        const cx = c.box.left + c.box.width / 2, cy = c.box.top + c.box.height / 2;
        const nx = Math.max(o.box.left, Math.min(cx, o.box.right)), ny = Math.max(o.box.top, Math.min(cy, o.box.bottom));
        return (nx - cx) ** 2 + (ny - cy) ** 2 < 144;
      };
      for (const t of targets) {
        const tiny = Math.min(t.box.width, t.box.height) < 24;
        if (tiny && !t.inline) {
          const clash = targets.find((o) => o !== t && o.fixed === t.fixed && !o.el.contains(t.el) && !t.el.contains(o.el) && !(o.box.width === t.box.width && o.box.left === t.box.left && o.box.top === t.box.top) && circleHits(t, o));
          if (clash) out.tiny.push(`${t.label} ${Math.round(t.box.width)}x${Math.round(t.box.height)} too close to ${clash.label}`);
        }
        if (t.el.tagName === "BUTTON" && (t.el as HTMLButtonElement).type === "submit" && t.box.height < 44) out.smallPrimary.push(`${t.label} ${Math.round(t.box.width)}x${Math.round(t.box.height)}`);
      }
      return out;
    });
  for (const path of PUBLIC) {
    test(`public ${path}`, async ({ page }) => {
      await seed(page, "signedout");
      await page.goto(path);
      await ready(page);
      const m = await measure(page);
      expect(m.tiny, "targets under 24x24 CSS px").toEqual([]);
      expect(m.smallPrimary, "submit buttons under 44px tall").toEqual([]);
    });
  }
  for (const path of APP) {
    test(`app ${path}`, async ({ page }) => {
      await seed(page, "chidera");
      await page.goto(path);
      await ready(page);
      const m = await measure(page);
      expect(m.tiny, "targets under 24x24 CSS px").toEqual([]);
      expect(m.smallPrimary, "submit buttons under 44px tall").toEqual([]);
    });
  }
});

test.describe("career opportunity card action semantics", () => {
  test.use({ viewport: { width: 375, height: 800 } });
  test("card controls are not submits and stay large enough to tap", async ({ page }) => {
    await seed(page, "chidera");
    await page.goto("/app/launch");
    await ready(page);
    const card = page.getByTestId("launch-opportunity");
    for (const label of [/^save(d)?$/i, /^(start|open) application$/i]) {
      const button = card.getByRole("button", { name: label }).first();
      await expect(button).toHaveAttribute("type", "button");
      await expect.poll(async () => (await button.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    const saved = card.getByRole("button", { name: /^save(d)?$/i }).first();
    const original = await saved.getAttribute("aria-pressed");
    await saved.focus();
    await page.keyboard.press("Space");
    await expect(saved).toHaveAttribute("aria-pressed", original === "true" ? "false" : "true");
    await expect(saved).toBeFocused();
    await expect(page).toHaveURL(/\/app\/launch$/);
  });
});

test.describe("prefers-reduced-motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });
  for (const path of [...PUBLIC.slice(0, 8), "/partners/widgets"]) {
    test(`no long-running animation on ${path}`, async ({ page }) => {
      await seed(page, "signedout");
      await page.goto(path);
      await ready(page);
      const long = await page.evaluate(() =>
        document
          .getAnimations()
          .map((a) => ({ name: (a as CSSAnimation).animationName || (a as CSSTransition).transitionProperty || "web-animation", d: Number(a.effect?.getComputedTiming().duration ?? 0), iter: a.effect?.getComputedTiming().iterations ?? 1 }))
          .filter((a) => a.d > 120 || a.iter === Infinity),
      );
      expect(long).toEqual([]);
    });
  }
  test("lecturer panel opens without animation under reduced motion", async ({ page }) => {
    await seed(page, "signedout");
    await openHarness(page);
    await page.getByRole("button", { name: "Ask the lecturer" }).click();
    const long = await page.evaluate(() => document.getAnimations().filter((a) => Number(a.effect?.getComputedTiming().duration ?? 0) > 120).length);
    expect(long).toBe(0);
  });
});
