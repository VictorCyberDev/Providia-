import { expect, test } from "@playwright/test";
import { readStore, seed } from "./helpers";
import type { State } from "../src/lib/store";

const id = "withdrawn-runtime-only-2027";
const appId = "m00-local-draft-after-withdrawal";

/** Synthetic localStorage fixture: not a real authenticated production-account test. */
test("missing live-only scholarship retains saved application and statement across navigation and refresh", async ({ page }) => {
  await seed(page, "chidera");
  await page.evaluate(({ oppId, applicationId }) => {
    const raw = window.localStorage.getItem("pv:state:v2");
    if (!raw) throw new Error("Missing seeded local state");
    const state = JSON.parse(raw) as State;
    const now = Date.now();
    state.saved = [...state.saved, oppId];
    state.applications = [...state.applications, {
      id: applicationId,
      oppId,
      status: "in-progress",
      createdAt: now,
      updatedAt: now,
      checklist: {},
      statement: { text: "Retain my statement across withdrawal and page reload.", answers: ["A", "B", "C"], aiChars: 0, updatedAt: now, savedAt: now },
      letterIds: [],
      submittedAt: null,
      csat: null,
    }];
    window.localStorage.setItem("pv:state:v2", JSON.stringify(state));
  }, { oppId: id, applicationId: appId });

  await page.goto("/app/applications");
  const missing = page.getByTestId("unavailable-saved-opportunity").filter({ hasText: "Withdrawn Runtime Only" });
  await expect(missing).toBeVisible();
  await expect(missing).toContainText("saved on this device");
  await missing.getByRole("link", { name: /Continue saved preparation/ }).click();
  await expect(page).toHaveURL(new RegExp("/app/applications/" + appId + "$"));
  await expect(page.getByText("Requirements not loaded")).toBeVisible();
  await expect(page.getByRole("button", { name: "Open official portal to submit" })).toBeDisabled();

  await page.goto("/app/applications/" + appId + "/statement");
  await expect(page).toHaveURL(new RegExp("/app/applications/" + appId + "/statement$"));
  await page.reload();
  const restored = await readStore<State>(page);
  expect(restored.saved).toContain(id);
  expect(restored.applications.find((a) => a.id === appId)?.statement?.text).toContain("across withdrawal and page reload");
});
