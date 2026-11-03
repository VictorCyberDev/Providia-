import { withReturnSource, type ReturnSource } from "./events";

/**
 * Lifecycle messages written from real context, never "Finish setting up Providia".
 * Pure: the caller passes facts it actually has; a message is produced only when there is something true to say.
 */
export interface LifecycleFacts {
  field?: string;
  newMatches?: number;
  saved?: { oppId: string; title: string; daysLeft: number };
  application?: { appId: string; title: string; missingCount: number; nextLabel?: string };
  gpaImproved?: { title: string };
}

export interface LifecycleMessage {
  kind: "new_matches" | "saved_deadline" | "documents_missing" | "match_improved";
  title: string;
  body: string;
  href: string;
  channel: Exclude<ReturnSource, "direct" | "ambassador" | "referral">;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function composeLifecycle(f: LifecycleFacts): LifecycleMessage[] {
  const out: LifecycleMessage[] = [];
  if (f.application && f.application.missingCount > 0) {
    const a = f.application;
    out.push({
      kind: "documents_missing", channel: "email",
      title: `You still need ${plural(a.missingCount, "thing", "things")} for your ${a.title} application`,
      body: a.nextLabel ? `Next: ${a.nextLabel}.` : "Pick up where you stopped.",
      href: withReturnSource(`/app/applications/${a.appId}`, "email"),
    });
  }
  if (f.saved && f.saved.daysLeft >= 0 && f.saved.daysLeft <= 14) {
    out.push({
      kind: "saved_deadline", channel: "email",
      title: `${f.saved.title} closes in ${plural(f.saved.daysLeft, "day", "days")}`,
      body: "You saved it. Start your application while there is still time.",
      href: withReturnSource(`/app/s/${f.saved.oppId}`, "saved_deadline"),
    });
  }
  if (f.newMatches && f.newMatches > 0) {
    out.push({
      kind: "new_matches", channel: "email",
      title: `${plural(f.newMatches, "new", "new")} ${f.field ? `${f.field} ` : ""}${f.newMatches === 1 ? "scholarship matches" : "scholarships match"} your profile`.replace(/^1 new/, "1 new").replace(/^(\d+) new new/, "$1 new"),
      body: "See why each one fits you.",
      href: withReturnSource("/app/explore", "new_match"),
    });
  }
  if (f.gpaImproved) {
    out.push({ kind: "match_improved", channel: "email", title: "Adding your result improved one of your eligibility checks", body: `${f.gpaImproved.title} is now checked against your result.`, href: withReturnSource("/app/explore", "email") });
  }
  return out;
}
