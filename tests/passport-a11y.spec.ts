import { expect, test, type Locator, type Page } from "@playwright/test";
import { seed } from "./helpers";

const FILE = `${"InternationalAdmissionsTranscriptSupportingDocument".repeat(3)}.pdf`;
const PROOF = "ProgrammeEvaluationWorkSampleWithoutWordBreaks".repeat(4);

async function expectInsetFocus(page: Page, previous: Locator, row: Locator) {
  await previous.focus();
  await page.keyboard.press("Tab");
  await expect(row).toBeFocused();
  await expect(row).toHaveCSS("outline-style", "solid");
  await expect(row).toHaveCSS("outline-offset", "-4px");
}

async function expectFitsColumn(value: Locator) {
  await expect(value).toBeVisible();
  expect(await value.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
}

test("Application Passport evidence rows keep their focus ring and wrap private labels at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await seed(page, "chidera", { theme: "light" });
  await page.evaluate((fileName) => {
    const key = "pv:state:v2";
    const state = JSON.parse(localStorage.getItem(key) ?? "{}") as { vault: { type: string; name: string }[] };
    const studentId = state.vault.find((doc) => doc.type === "student-id");
    if (!studentId) throw new Error("the demo has no Student ID fixture");
    studentId.name = fileName;
    localStorage.setItem(key, JSON.stringify(state));
  }, FILE);
  await page.route("**/api/mastery/proof", (route) => route.fulfill({
    json: {
      passportItems: [{
        key: "synthetic-proof",
        label: "Accepted synthetic proof",
        value: PROOF,
        status: "known",
        source: "mastery",
        href: "/app/proof",
      }],
    },
  }));

  await page.goto("/app/application-passport");
  const passport = page.getByTestId("application-passport");
  await expect(passport.getByRole("heading", { name: "Your reusable application evidence" })).toBeVisible();
  const facts = passport.getByRole("region", { name: "Profile facts" });
  await expectInsetFocus(page, facts.getByRole("link", { name: "Update" }), facts.getByRole("link", { name: /^Country/ }));

  const docs = passport.getByRole("region", { name: "Reusable documents" });
  const studentId = docs.getByRole("link", { name: /^Student ID/ });
  await expect(studentId).toHaveAttribute("href", "/app/vault/doc_sid");
  await expectInsetFocus(page, docs.getByRole("link", { name: /^Passport data page/ }), studentId);
  await expectFitsColumn(studentId.getByText(FILE, { exact: true }));

  const skills = passport.getByRole("region", { name: "Proof of skill" });
  const accepted = skills.getByRole("link", { name: /^Accepted synthetic proof/ });
  await expect(accepted).toHaveAttribute("href", "/app/proof");
  await expectInsetFocus(page, skills.getByRole("link", { name: "Open Proof", exact: true }), accepted);
  await expectFitsColumn(accepted.getByText(PROOF, { exact: true }));
});
