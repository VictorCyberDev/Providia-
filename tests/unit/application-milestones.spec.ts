import { expect, test } from "@playwright/test";
import { upcomingApplicationMilestones } from "../../src/lib/search/application-milestones";

test("January initial application disappears at its exact official instant; February completion is not a new window", () => {
  const get = (instant: string) => upcomingApplicationMilestones(new Date(instant)).filter((d) => d.name.startsWith("Radboud"));
  const before = get("2027-01-31T22:58:59.999Z");
  expect(before).toHaveLength(2);
  expect(before[0]).toMatchObject({ display: "31 Jan 2027", time: "23:59 CET", checked: "3 Dec 2026" });
  expect(before[0].source).toBe("https://www.ru.nl/en/education/scholarships/radboud-scholarship-programme");
  const at = get("2027-01-31T22:59:00Z");
  expect(at).toHaveLength(1);
  expect(at[0].detail).toContain("not a new application window");
  expect(get("2027-02-14T22:59:00Z")).toHaveLength(0);
});

test("exactly timed existing milestones stop at the provider cutoff, not end of UTC day", () => {
  expect(upcomingApplicationMilestones(new Date("2026-12-08T15:59:59Z")).some((d) => d.name.startsWith("Commonwealth"))).toBe(true);
  expect(upcomingApplicationMilestones(new Date("2026-12-08T16:00:00Z")).some((d) => d.name.startsWith("Commonwealth"))).toBe(false);
});


test("Commonwealth names separate application steps and links official eligible courses", () => {
  const row = upcomingApplicationMilestones(new Date("2026-12-04T12:00:00Z")).find((d) => d.name.startsWith("Commonwealth"));
  expect(row).toMatchObject({
    cutoff: "2026-12-08T16:00:00Z",
    checked: "4 Dec 2026",
    source: "https://cscuk.fcdo.gov.uk/scholarships/commonwealth-shared-scholarships-applications/",
    providerResource: { label: "Check approved Master’s courses", url: "https://cscuk.fcdo.gov.uk/commonwealth-shared-scholarships-eligible-courses/" },
  });
  expect(row?.detail).toContain("at least two references");
  expect(row?.detail).toContain("university’s own timing");
  expect(upcomingApplicationMilestones(new Date("2026-12-08T16:00:00Z")).some((d) => d.name.startsWith("Commonwealth") && d.providerResource)).toBe(false);
});

test("Camp Rising Sun displays two scoped deadlines with the sponsor's reference instructions", () => {
  const get = (instant: string) => upcomingApplicationMilestones(new Date(instant)).filter((d) => d.name.startsWith("Camp Rising Sun"));
  const before = get("2027-01-01T04:58:59.999Z");
  expect(before).toHaveLength(2);
  expect(before[0]).toMatchObject({ display: "31 Dec 2026", time: "11:59 p.m. New York time (EST)", checked: "4 Dec 2026" });
  expect(before[0].detail).toContain("Nigeria, other unlisted regions");
  expect(before[0].detail).toContain("one reference from a non-family adult");
  expect(before[1].name).toContain("California, Ecuador and the Netherlands");
  expect(before[1].detail).toContain("not the entire US");
  for (const row of before) {
    expect(row.source).toBe("https://www.lajf.org/crs2027");
    expect(row.providerResource?.url).toBe("https://www.lajf.org/faq-crs");
    expect(row.guide).toBeUndefined();
  }
  expect(get("2027-01-01T04:59:00Z").map((d) => d.date)).toEqual(["2027-01-15"]);
  expect(get("2027-01-16T04:58:59.999Z")).toHaveLength(1);
  expect(get("2027-01-16T04:59:00Z")).toHaveLength(0);
});
