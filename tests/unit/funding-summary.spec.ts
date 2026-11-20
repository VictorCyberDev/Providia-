import { expect, test } from "@playwright/test";
import { summarizeFunding, type FundingSummaryRow } from "../../src/lib/intel/funding-summary";

const row = (overrides: Partial<FundingSummaryRow> = {}): FundingSummaryRow => ({
  submitted: false, closed: false, warning: false, sourceUnconfirmed: false,
  days: 10, eligibility: "eligible", ...overrides,
});

test.describe("M00 Funding Command Center trust-aligned summary", () => {
  test("counts only current, non-warning, source-confirmed unsubmitted listings as active or urgent", () => {
    const rows = [
      row({ days: 0 }), row({ days: 14 }), row({ days: 15 }),
      row({ days: null }), row({ days: -1, closed: true }),
      row({ warning: true }), row({ sourceUnconfirmed: true }),
      row({ submitted: true }), row({ closed: true, sourceUnconfirmed: true }),
    ];
    expect(summarizeFunding(rows)).toMatchObject({ active: 4, urgent: 2, needsInfo: 4 });
  });

  test("missing saved records contribute to review, never active, urgent or source-confirmed counters", () => {
    expect(summarizeFunding([row({ sourceUnconfirmed: true, days: 2 })], 3))
      .toEqual({ active: 0, urgent: 0, needsInfo: 4 });
  });

  test("eligibility uncertainty adds review without suppressing a separately source-confirmed target", () => {
    expect(summarizeFunding([row({ eligibility: "likely" }), row({ eligibility: "cannot-tell" })]))
      .toEqual({ active: 2, urgent: 2, needsInfo: 2 });
  });

  test("submitted warning and closed records never inflate outstanding counts", () => {
    expect(summarizeFunding([row({ warning: true, submitted: true }), row({ closed: true, submitted: true })]))
      .toEqual({ active: 0, urgent: 0, needsInfo: 0 });
  });
});
