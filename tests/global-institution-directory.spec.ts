import { expect, test } from "@playwright/test";

test("the international institution directory serves 350 candidates without institutional stationery", async ({ request }) => {
  const response = await request.get("/api/institutions");
  expect(response.ok()).toBe(true);
  const data = await response.json();
  expect(data.count).toBe(350);
  expect(data.counts).toEqual({ registryExact: 322, registryCandidate: 21, researchPending: 7 });
  expect(data.officialStationeryAuthorized).toBe(false);
  expect(data.institutions.filter((x: { country: string }) => x.country === "IN")).toHaveLength(35);
  expect(data.institutions.filter((x: { country: string }) => x.country === "GB")).toHaveLength(35);
  expect(data.institutions.some((x: { institution: string }) => x.institution === "Indian Institute of Technology Bombay")).toBe(true);
  expect(JSON.stringify(data)).not.toContain('"crest"');
  expect(JSON.stringify(data)).not.toContain('"signature"');
});
