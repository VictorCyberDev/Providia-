import { expect, test } from "@playwright/test";

test("expressive landing gives public paths to funding, lessons and careers without a gate", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const hero = page.getByTestId("expressive-hero");
  await expect(hero.getByRole("heading", { level: 1 })).toContainText("Build skills");
  await expect(hero.getByRole("link", { name: "Browse scholarships" })).toHaveAttribute("href", "/scholarships");
  await expect(hero.getByRole("link", { name: /Explore a career/ })).toHaveAttribute("href", "/careers");
  const fits = await hero.evaluate(el => el.scrollWidth <= el.clientWidth + 1);
  expect(fits).toBe(true);
  await hero.getByRole("link", { name: /Build a skill/ }).click();
  await expect(page).toHaveURL(/\/learn$/);
  await expect(page.getByTestId("expressive-learn").getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("search", { name: "Find a course" })).toBeVisible();
});

test("public Opportunities, Career and Pricing remain open and mobile-friendly", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [path, id] of [
    ["/opportunities", "expressive-opportunities"],
    ["/careers", "expressive-career-route"],
    ["/pricing", "expressive-pricing"],
  ]) {
    const response = await page.goto(path);
    expect(response?.ok(), path).toBe(true);
    await expect(page.getByTestId(id), path).toBeVisible();
    const layout = await page.evaluate(() => {
      const { clientWidth, scrollWidth } = document.documentElement;
      const candidates = scrollWidth <= clientWidth + 1 ? [] : Array.from(document.querySelectorAll("body *"))
        .filter((element) => element.getBoundingClientRect().right > clientWidth + 1)
        .slice(0, 12)
        .map((element) => ({ tag: element.tagName, class: element.getAttribute("class"), right: Math.round(element.getBoundingClientRect().right) }));
      return { clientWidth, scrollWidth, candidates };
    });
    expect(layout.scrollWidth, `${path} overflows: ${JSON.stringify(layout)}`).toBeLessThanOrEqual(layout.clientWidth + 1);
  }
});

test("mobile navigation keeps the menu and its currency control inside the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto("/opportunities");
  const menu = page.getByRole("button", { name: "Menu", exact: true });
  await expect(menu).toBeVisible();
  expect(await menu.evaluate((element) => element.getBoundingClientRect().right))
    .toBeLessThanOrEqual(320);
  await menu.click();
  const dialog = page.getByRole("dialog", { name: "Menu" });
  await expect(dialog.getByRole("combobox", { name: "Show amounts in" })).toBeVisible();
});

test("mobile menu exposes a visible native search action at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto("/");
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  const search = page.getByRole("dialog", { name: "Menu" }).getByRole("search", { name: "Find scholarships" });
  const query = search.getByRole("searchbox", { name: "Search scholarships" });
  const submit = search.getByRole("button", { name: "Search", exact: true });
  await expect(query).toBeVisible();
  await expect(submit).toBeVisible();
  await expect(submit).toHaveAttribute("type", "submit");
  const bounds = await submit.boundingBox();
  expect(bounds?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect((bounds?.x ?? 320) + (bounds?.width ?? 1)).toBeLessThanOrEqual(320);
  await query.fill("engineering");
  const request = page.waitForRequest((r) => {
    const url = new URL(r.url());
    return r.method() === "GET" && url.pathname === "/scholarships" && url.searchParams.get("q") === "engineering";
  });
  await submit.click();
  await request;
  await expect(page).toHaveURL(/\/scholarships\?q=engineering$/);
  await expect(page.getByRole("dialog", { name: "Menu" })).toHaveCount(0);
});
