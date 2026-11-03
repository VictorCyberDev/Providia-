"use client";
import { useMemo } from "react";
import { usePathname } from "next/navigation";
import { getOpportunity } from "@/data";
import { explainMatch } from "@/domain/match/explain";
import type { AskContext } from "@/domain/ask/context";
import { assessMatch, intelProfileOf } from "@/lib/intel";
import { nextStepFor, resolveForApplication } from "@/lib/context-bridge";
import { useStore, type State } from "@/lib/store";
import { DEMO_TODAY } from "@/data";

const selProfile = (s: State) => s.profile;
const selSaved = (s: State) => s.saved;
const selApps = (s: State) => s.applications;
const selVault = (s: State) => s.vault;
const selCv = (s: State) => s.cv;
const selLetters = (s: State) => s.letters;

/** Safe, structured context for Ask: the current screen, the opportunity, the next step, why it matches. No document contents. */
export function useAskContext(): AskContext {
  const path = usePathname();
  const profile = useStore(selProfile);
  const saved = useStore(selSaved);
  const applications = useStore(selApps);
  const vault = useStore(selVault);
  const cv = useStore(selCv);
  const letters = useStore(selLetters);
  return useMemo(() => {
    const ctx: AskContext = { page: "other" };
    if (profile.country) ctx.educationCountry = profile.country;
    if (profile.level) ctx.level = profile.level;
    const field = profile.course || profile.fields[0];
    if (field) ctx.field = field;
    try {
      const m = path.match(/^\/app\/(s|applications)\/([^/]+)/);
      ctx.page = path === "/app" ? "home" : path.startsWith("/app/explore") ? "scholarships" : m?.[1] === "s" ? "scholarship" : m?.[1] === "applications" ? "application" : path.startsWith("/app/applications") ? "applications" : path.startsWith("/app/me") ? "profile" : "other";
      const state = { profile, saved, applications, vault, cv, letters };
      const { next } = nextStepFor(state, getOpportunity);
      ctx.next = { title: next.title, explanation: next.explanation };
      const app = m?.[1] === "applications" ? applications.find((a) => a.id === m[2]) : undefined;
      const o = m?.[1] === "s" ? getOpportunity(m[2]!) : app ? getOpportunity(app.oppId) : undefined;
      if (o) {
        ctx.opportunityId = o.id;
        const ex = explainMatch(assessMatch(o, intelProfileOf(profile, false), DEMO_TODAY), { oppId: o.id, country: profile.country, level: profile.level });
        ctx.match = { headline: ex.headline, why: ex.why, ...(ex.missing ? { missing: ex.missing.text } : {}) };
        ctx.requirements = resolveForApplication(state, o, app ?? null).filter((r) => r.requirement.scope === "scholarship").map((r) => ({ label: r.requirement.label, status: r.status }));
      }
    } catch {
      /* context is best-effort: Ask still works without it */
    }
    return ctx;
  }, [path, profile, saved, applications, vault, cv, letters]);
}
