import { expect, test } from "@playwright/test";
import type { Opportunity } from "../../src/data/types";
import type { Application, Notice, Routine, State } from "../../src/lib/store";
import {
  compileDeadlineLifecycleNotices,
  deriveDeadlineLifecycleSignals,
  lifecycleChannelEligibility,
  lifecycleStoreNotice,
  planNewLifecycleNotices,
  selectedDeadlineDays,
} from "../../src/lib/retention/runtime";

const routine = (days: number, on = true): Routine => ({ id: `r${days}`, if: `Deadline in ${days} days`, then: "Notify me", on });
const app = (status: Application["status"] = "in-progress"): Application => ({
  id: "app-1",
  oppId: "opp-1",
  status,
  createdAt: 1,
  updatedAt: 1,
  checklist: {},
  statement: null,
  letterIds: [],
  submittedAt: status === "submitted" ? 1 : null,
  csat: null,
});
const opportunity = (patch: Partial<Opportunity> = {}): Opportunity => ({
  id: "opp-1",
  slug: "example-2027",
  title: "Example Scholarship 2027",
  shortTitle: "Example Scholarship",
  summary: "Example",
  provider: "Example Foundation",
  trust: "verified",
  country: "XX",
  continent: "unknown",
  levels: ["undergraduate"],
  fields: ["any"],
  funding: "full",
  amountText: "Full funding",
  deadline: "2026-10-22",
  badges: [],
  eligibility: { countries: "any" },
  requirements: [],
  officialUrl: "https://example.org/apply",
  lastVerified: "2026-10-14",
  scamSignals: [],
  ...patch,
});

test.describe("M10 retention runtime", () => {
  test("reads only enabled bounded deadline routines", () => {
    expect(selectedDeadlineDays([routine(7), routine(14), routine(3, false), { id: "x", if: "New 90%+ match", then: "Notify", on: true }])).toEqual([7, 14]);
  });

  test("derives a deadline signal only for a saved or actively tracked opportunity on the selected day", () => {
    const opp = opportunity();
    expect(deriveDeadlineLifecycleSignals([opp], { saved: [], applications: [], routines: [routine(7)] }, "2026-10-15")).toHaveLength(0);
    expect(deriveDeadlineLifecycleSignals([opp], { saved: [opp.id], applications: [], routines: [routine(7)] }, "2026-10-15")).toHaveLength(1);
    expect(deriveDeadlineLifecycleSignals([opp], { saved: [], applications: [app()], routines: [routine(7)] }, "2026-10-15")).toHaveLength(1);
    expect(deriveDeadlineLifecycleSignals([opp], { saved: [opp.id], applications: [], routines: [routine(3)] }, "2026-10-15")).toHaveLength(0);
  });

  test("terminal applications suppress deadline nags even when starting the application implicitly saved it", () => {
    const signals = deriveDeadlineLifecycleSignals([opportunity()], { saved: ["opp-1"], applications: [app("submitted")], routines: [routine(7)] }, "2026-10-15");
    expect(signals).toHaveLength(0);
  });

  test("deadline evidence identity is stable and warning listings remain neutral", () => {
    const notices = compileDeadlineLifecycleNotices([opportunity({ trust: "warning" })], { saved: ["opp-1"], applications: [], routines: [routine(7)] }, "2026-10-15");
    expect(notices).toHaveLength(1);
    expect(notices[0]?.id).toContain("deadline-near:opp-1:deadline:");
    expect(notices[0]?.title).toContain("Saved warning listing");
  });

  test("materialization deduplicates existing lifecycle notices and caps a boot burst", () => {
    const drafts = [1, 2, 3, 4].map((n) => ({
      id: `life:${n}`,
      at: 10 - n,
      kind: "system" as const,
      title: `Change ${n}`,
      body: "Changed",
      href: `/app/s/${n}`,
      dedupeKey: String(n),
      signalKind: "material-change" as const,
    }));
    const existing: Notice[] = [{ ...lifecycleStoreNotice(drafts[0]!), read: false }];
    expect(planNewLifecycleNotices(drafts, existing, 2).map((x) => x.id)).toEqual(["life:2", "life:3"]);
  });

  test("return attribution is attached only to the stored lifecycle destination", () => {
    const draft = compileDeadlineLifecycleNotices([opportunity()], { saved: ["opp-1"], applications: [], routines: [routine(7)] }, "2026-10-15")[0]!;
    expect(lifecycleStoreNotice(draft).href).toContain("pv_return=lifecycle");
  });

  test("outbound eligibility cannot bypass existing account/device preferences", () => {
    const draft = compileDeadlineLifecycleNotices([opportunity()], { saved: ["opp-1"], applications: [], routines: [routine(7)] }, "2026-10-15")[0]!;
    const state = {
      consents: {
        reminders: { on: false },
        digest: { on: false },
      },
      notifications: { push: false },
    } as unknown as Pick<State, "consents" | "notifications">;
    expect(lifecycleChannelEligibility(draft, state)).toEqual({ inApp: true, deadlineEmail: false, digestEmail: false, device: false });
  });
});
