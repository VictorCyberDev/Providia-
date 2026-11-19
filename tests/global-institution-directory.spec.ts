import { expect, test } from "@playwright/test";
import { seed } from "./helpers";

test("the international institution directory serves 350 candidates without institutional stationery", async ({ request }) => {
  const response = await request.get("/api/institutions");
  expect(response.ok()).toBe(true);
  const data = await response.json();
  expect(data.count).toBe(350);
  expect(data.counts).toEqual({ registryExact: 322, registryCandidate: 21, officialSiteIdentified: 7, researchPending: 0 });
  expect(data.officialStationeryAuthorized).toBe(false);
  expect(data.institutions.filter((x: { country: string }) => x.country === "IN")).toHaveLength(35);
  expect(data.institutions.filter((x: { country: string }) => x.country === "GB")).toHaveLength(35);
  expect(data.institutions.some((x: { institution: string }) => x.institution === "Indian Institute of Technology Bombay")).toBe(true);
  expect(JSON.stringify(data)).not.toContain('"crest"');
  expect(JSON.stringify(data)).not.toContain('"signature"');
});

test("country filter searches international universities without offering an official template", async ({ page }) => {
  await seed(page, "chidera");
  await page.goto("/app/letters/new?app=app_delta");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Filter universities by country").selectOption("GB");
  await page.getByLabel("Your university").fill("University of Oxford");
  const menu=page.getByRole("listbox", { name: "Universities available for typed recommendation drafts" });
  const option=menu.getByRole("button", { name: /University of Oxford/ });
  await expect(option).toBeVisible();
  await expect(option).toContainText("Unofficial typed draft");
  await page.screenshot({path:"test-results/global-university-selection.png",fullPage:true});
  await option.click();
  await expect(page.getByLabel("Your university")).toHaveValue("University of Oxford");
  await expect(page.getByTestId("letterhead-picked")).toHaveCount(0);
});

test("Nigerian university branded catalog remains available after global expansion", async ({ page }) => {
  await seed(page, "chidera");
  await page.goto("/app/letters/new?app=app_delta");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Prepare your recommendation letter" })).toBeVisible();
  await page.getByLabel("Your university").fill("unilag");
  await page.getByRole("listbox", { name: "Universities with official letterheads" })
    .getByRole("button", { name: /University of Lagos/ }).click();
  await expect(page.getByTestId("letterhead-picked")).toContainText("University of Lagos");
});
