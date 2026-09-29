"use client";
import { defaultState, POLICY, type State } from "../../src/lib/store";

const DAY = 86_400_000;
/** Demo "now" anchored to the sample data's today (24 Sep 2026, 10:00 WAT). */
export const DEMO_NOW = Date.UTC(2026, 8, 24, 9, 0, 0);
const t = (daysAgo: number, h = 10, m = 0) => DEMO_NOW - daysAgo * DAY + (h - 10) * 3_600_000 + m * 60_000;

const STATEMENT = `Every evening at 7 pm, our hostel went dark. Forty of us were trying to study for exams by phone torchlight. With two friends, I rebuilt four salvaged solar panels into a charging station that now keeps the whole floor running.

That project taught me what I want from electrical engineering: practical power for the places the grid forgets. [Keep going in your own words — what you’d build next, and why this scholarship helps.]`;

/**
 * "Explore as Chidera": the fictional persona from the design canvas
 * (Nigeria · Electrical & Electronic Engineering · 400 level).
 * Everything here is SAMPLE data and lives only in this browser.
 */
export function chideraState(keep: Pick<State, "settings" | "cookieConsent" | "admin">): State {
  const on = (daysAgo: number, h: number, m: number, version: string = POLICY.privacy) => ({ on: true, since: t(daysAgo, h, m), version });
  return {
    ...defaultState,
    ...keep,
    seenColdOpen: true,
    user: {
      id: "u_sample_chidera",
      email: "chidera.nwosu@example.com",
      fullName: "Chidera Nwosu",
      method: "email",
      emailVerified: true,
      passwordHash: null,
      googleLinked: true,
      createdAt: t(0, 10, 1),
      staySignedIn: true,
    },
    profile: {
      ...defaultState.profile,
      country: "NG",
      countrySource: "ip",
      phone: "+2348035550142",
      level: "postgraduate",
      isAdult: true,
      course: "Electrical & Electronic Engineering",
      yearOfStudy: "Final year (400 level)",
      institution: "[Federal university]",
      fields: ["engineering"],
      cgpa: { value: 4.21, scale: 5 },
      exams: {
        waec: {
          year: "2021",
          grades: [
            { subject: "English Language", grade: "B2" },
            { subject: "Mathematics", grade: "A1" },
            { subject: "Physics", grade: "A1" },
            { subject: "Chemistry", grade: "B3" },
            { subject: "Biology", grade: "B2" },
            { subject: "Further Maths", grade: "A1" },
          ],
        },
      },
      onboardingStep: 9,
      onboarded: true,
      skipped: ["student-id"],
    },
    consents: {
      ...defaultState.consents,
      personalise: on(0, 10, 14),
      aiProfile: on(0, 10, 31),
      documents: on(0, 10, 9, POLICY.consentCard),
      reminders: on(0, 10, 14),
    },
    consentLog: [
      { at: t(0, 10, 31), layer: "account", key: "aiProfile", action: "turned-on", version: POLICY.privacy, region: "NG", variant: "signup" },
      { at: t(0, 10, 14), layer: "account", key: "personalise", action: "turned-on", version: POLICY.privacy, region: "NG", variant: "signup" },
      { at: t(0, 10, 9), layer: "account", key: "documents", action: "agreed", version: POLICY.consentCard, region: "NG", variant: "consent-card" },
      { at: t(0, 10, 2), layer: "cookie", key: "analytics", action: "rejected", version: POLICY.cookies, region: "NG", variant: "banner" },
      { at: t(0, 10, 1), layer: "account", key: "terms", action: "accepted", version: `${POLICY.terms} · Privacy ${POLICY.privacy}`, region: "NG", variant: "signup" },
    ],
    saved: ["commonwealth-masters-scholarship-2027", "chevening-scholarship-2027", "kaust-fellowship-fall-2027"],
    applications: [
      {
        id: "app_delta",
        oppId: "commonwealth-masters-scholarship-2027",
        status: "in-progress",
        createdAt: t(2),
        updatedAt: t(0, 9, 12),
        checklist: { waec: true, "cgpa-slip": true, "student-id": true, statement: true },
        statement: { text: STATEMENT, answers: ["I’m in my final year of EEE and I want a master’s in energy systems so I can work on off-grid power.", "Our hostel lost power every evening. I built a small solar charging station with two friends from salvaged panels. 40 students use it daily.", "The master’s itself, and the chance to bring what I learn back to rural electrification in Nigeria."], aiChars: 310, updatedAt: t(0, 9, 12), savedAt: t(0, 9, 12) },
        letterIds: ["let_okeke"],
        submittedAt: null,
        csat: null,
      },
      {
        id: "app_wawit",
        oppId: "kaust-fellowship-fall-2027",
        status: "in-progress",
        createdAt: t(1),
        updatedAt: t(1),
        checklist: { cv: true },
        statement: null,
        letterIds: [],
        submittedAt: null,
        csat: null,
      },
      {
        id: "app_crestfield",
        oppId: "aspire-leaders-program-2026-cohort-4",
        status: "submitted",
        createdAt: t(6),
        updatedAt: t(4),
        checklist: { waec: true, "cgpa-slip": true, "student-id": true },
        statement: null,
        letterIds: [],
        submittedAt: t(4),
        csat: 4,
      },
    ],
    letters: [
      {
        id: "let_okeke",
        template: "academic",
        refereeName: "Dr. Okeke (sample)",
        refereeEmail: "okeke@example.edu",
        answers: ["Dr. Okeke taught me Power Systems (EEE 405) and supervised our solar charging project in 300 level."],
        text: "To the Selection Committee,\n\nI am pleased to recommend Chidera Nwosu, whom I taught in Power Systems (EEE 405) and supervised on a student-led solar charging project…\n\n[Referee adds their own observations here]",
        versions: [{ at: t(2), by: "ai", label: "AI draft", text: "" }],
        share: null,
      },
    ],
    vault: [
      { id: "doc_waec", name: "WAEC result", type: "waec", size: 1_200_000, mime: "application/pdf", addedAt: t(0, 10, 9), usedIn: [{ appId: "app_delta", at: t(2) }] },
      { id: "doc_cgpa", name: "CGPA result slip", type: "cgpa-slip", size: 380_000, mime: "image/jpeg", addedAt: t(1), note: "Image · auto-cropped", usedIn: [] },
      { id: "doc_sid", name: "Student ID card", type: "student-id", size: 290_000, mime: "image/jpeg", addedAt: t(1), note: "Image · front and back", usedIn: [] },
    ],
    notices: [
      { id: "n1", at: t(0, 9, 0), kind: "deadline", title: "Commonwealth Master’s closes soon", body: "You’re 80% ready. One letter left.", href: "/app/applications/app_delta", read: false },
      { id: "n2", at: t(0, 8, 12), kind: "match", title: "New matches for you", body: "Chevening Scholarships and more", href: "/app/explore", read: false },
      { id: "n3", at: t(1, 18, 0), kind: "nudge", title: "Add your JAMB result", body: "Needed by 3 of your matches", href: "/onboarding", read: true },
    ],
    notifications: { push: true, digest: false, quietHours: { on: true, from: "22:00", to: "07:00" } },
    security: {
      devices: [
        { id: "d1", name: "Tecno Spark 20 · Chrome", where: "Owerri", lastActive: DEMO_NOW, current: true },
        { id: "d2", name: "Windows · Edge", where: "Lagos", lastActive: t(2), current: false },
        { id: "d3", name: "Library PC · Firefox", where: "Owerri", lastActive: t(9), current: false },
      ],
      passkey: true,
      appLock: false,
      alerts: [{ id: "al1", at: t(0, 7, 42), kind: "login", where: "Windows · Edge · Lagos, Nigeria", resolved: false }],
    },
  };
}
