import { expect, test } from "@playwright/test";
import { confirmedPlantHealthApplicationForm, reviewKnownCollectorSnapshot } from "../../src/data/collector-source-corrections";

const slug = "planthealth-erasmus-mundus-2027-2029";
const home = "https://planthealth.upv.es/web/";
const form = "https://www.planthealth.upv.es/user/create_applicant";
const record = {
  collected: true, slug, officialUrl: home, deadline: "2026-12-31",
  lastVerified: "2026-11-21", updatedAt: "2026-11-21", requirements: [],
  verification: { applicationPortal: { status: "unchecked" }, funding: { status: "unconfirmed" } },
  article: { dek: "PlantHealth" },
  sources: [home, "https://planthealth.upv.es/web/apply/financial-support/"],
};

test("dated PlantHealth evidence augments one stale intake without changing source identity, funding or the machine date", () => {
  const corrected = reviewKnownCollectorSnapshot(record);
  expect(corrected).toMatchObject({
    officialUrl: home, deadline: "2026-12-31", deadlineNote: "Official first-call cutoff: 23:59 CET (UTC+1)",
    lastVerified: "2026-11-21", updatedAt: "2026-11-21",
    requirements: [{ doc: "transcript", status: "confirmed" }, { doc: "recommendation", status: "confirmed" }],
    verification: {
      applicationPortal: { status: "confirmed", checkedAt: "2026-12-04", source: form },
      funding: { status: "unconfirmed" },
    },
  });
  expect(record.requirements).toHaveLength(0);
  expect(record.verification.applicationPortal.status).toBe("unchecked");
});

test("a newer, already edited or different snapshot is not overwritten", () => {
  for (const change of [
    { collected: false }, { slug: "another" }, { deadline: "2027-12-31" },
    { updatedAt: "2026-12-05" }, { lastVerified: "2026-12-05" },
    { deadlineNote: "already edited" }, { officialUrl: "https://other.test/" },
    { requirements: [{ doc: "transcript" }] }, { verification: { applicationPortal: { status: "confirmed" } } },
  ]) {
    const different = { ...record, ...change };
    expect(reviewKnownCollectorSnapshot(different)).toBe(different);
  }
});

test("only the independently checked exact PlantHealth form is linked", () => {
  const checked = { status: "confirmed", source: form, checkedAt: "2026-12-04" };
  expect(confirmedPlantHealthApplicationForm(slug, checked)).toBe(form);
  expect(confirmedPlantHealthApplicationForm("unrelated", checked)).toBeUndefined();
  for (const evidence of [undefined, { ...checked, status: "unchecked" }, { ...checked, checkedAt: "2026-11-21" }, { ...checked, source: home }, { ...checked, source: "https://other.test/" }]) {
    expect(confirmedPlantHealthApplicationForm(slug, evidence)).toBeUndefined();
  }
});
