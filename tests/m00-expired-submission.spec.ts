import { expect, test } from "@playwright/test";
import { OPPORTUNITIES } from "../src/data/opportunities";
import { seed } from "./helpers";
import type { State } from "../src/lib/store";

/** Advance the browser past an editorial listing’s deadline, independent of the runner clock. */
test("expired saved opportunity never offers portal, final-review or submit progression", async ({ page }) => {
  const expired = OPPORTUNITIES.find((o) => /^\d{4}-\d{2}-\d{2}$/.test(o.deadline));
  expect(expired, "the bundled catalogue needs a dated listing").toBeDefined();
  const deadline = new Date(`${expired!.deadline}T12:00:00Z`);
  const afterDeadline = new Date(deadline.getTime() + 7 * 86_400_000);
  await page.clock.setFixedTime(afterDeadline);
  await seed(page, "chidera");
  const applicationId = "m00-expired-cycle-review";
  await page.evaluate(({ id, oppId }) => {
    const raw = window.localStorage.getItem("pv:state:v2");
    if (!raw) throw new Error("Missing seed state");
    const state = JSON.parse(raw) as State;
    const original = state.applications[0];
    if (!original) throw new Error("Fixture contains no application");
    const now = Date.now();
    state.applications = [...state.applications, {
      ...original, id, oppId, status: "in-progress",
      checklist: { ...original.checklist, "m9:portal-reviewed": true, "m9:final-reviewed": true },
      createdAt: now, updatedAt: now,
    }];
    state.saved.push(oppId);
    window.localStorage.setItem("pv:state:v2", JSON.stringify(state));
  }, { id: applicationId, oppId: expired!.id });

  await page.goto(`/app/applications/${applicationId}`);
  await expect(page.getByText("Continue to submission", { exact: true })).toHaveCount(0);
  await expect(page.getByText("This deadline has passed. Submission progression is disabled for this cycle.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Find a current application cycle" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open official portal to submit" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "I submitted it on the official portal" })).toBeDisabled();
  await expect(page.getByText("Requirements", { exact: true }).first()).toBeVisible();
});
