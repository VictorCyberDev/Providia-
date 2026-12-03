import { expect, test } from "@playwright/test";
import type { Opportunity } from "../../src/data/types";
import { acceptsApplicantCountry, isOpenCatalogueCycle } from "../../src/lib/search/open-inventory";
import { topicBySlug } from "../../src/components/web/topics";

const day = "2026-12-03";
const cycle = (partial?: Partial<Opportunity>) => ({
  deadline: "2026-12-03",
  trust: "verified",
  opens: "2026-12-03",
  levels: ["postgraduate"],
  country: "NG",
  eligibility: { countries: ["NG"] },
  type: "scholarship",
  ...partial,
}) as Opportunity;

test("catalogue open count respects opening times, inclusive deadline dates and blocked records", () => {
  expect(isOpenCatalogueCycle(cycle(), day)).toBe(true);
  expect(isOpenCatalogueCycle(cycle({ opens: undefined }), day)).toBe(true);
  expect(isOpenCatalogueCycle(cycle({ opens: "2026-12-04", deadline: "2026-12-07" }), day)).toBe(false);
  expect(isOpenCatalogueCycle(cycle({ deadline: "2026-12-02" }), day)).toBe(false);
  expect(isOpenCatalogueCycle(cycle({ deadline: "2027-02-29" }), day)).toBe(false);
  expect(isOpenCatalogueCycle(cycle({ trust: "warning" }), day)).toBe(false);
});

test("hosting in Nigeria alone is not evidence that a Nigerian applicant can apply", () => {
  const restricted = cycle({ eligibility: { countries: ["GH"] } });
  expect(acceptsApplicantCountry(restricted, "NG")).toBe(false);
  expect(topicBySlug("nigerian-students")!.filter(restricted)).toBe(false);
  expect(topicBySlug("nigerian-students")!.filter(cycle({ country: "GH" }))).toBe(true);
});

test("degree hubs exclude generic internships and fix the date boundary for closing soon", () => {
  const graduate = topicBySlug("masters-and-phd")!;
  expect(graduate.filter(cycle())).toBe(true);
  expect(graduate.filter(cycle({ type: "internship" }))).toBe(false);
  const closing = topicBySlug("closing-soon")!;
  expect(closing.filter(cycle({ deadline: "2026-12-17" }), day)).toBe(true);
  expect(closing.filter(cycle({ deadline: "2026-12-18" }), day)).toBe(false);
  expect(closing.filter(cycle({ deadline: "2026-12-02" }), day)).toBe(false);
});
