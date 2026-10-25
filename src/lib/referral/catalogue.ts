import { DEMO_TODAY, getOpportunities } from "@/data";
import { FRAMEWORKS } from "@/domain/career/registry";
import { diagnose } from "@/domain/career/diagnosis";
import { loadEvidence } from "@/lib/career/evidence-server";
import { getCourse } from "@/lib/learn/catalog";
import { programmeSlugOf } from "@/lib/search/taxonomy";
import type { ShareDeps } from "./shares";

/**
 * The public catalogues a share may point at (M23), and the server-side readiness computation. Server only.
 * An opportunity is shareable when it exists, is not a scam warning and is verified. Past deadlines are still resolvable so an old link
 * keeps working (the page shows the deadline as recorded), but only verified listings can be newly shared.
 */
export function serverShareCatalogue(): ShareDeps["catalogue"] {
  const find = (slug: string) => getOpportunities().find((o) => o.slug === slug || programmeSlugOf(o) === slug);
  return {
    shareableOpportunity: (slug) => {
      const o = find(slug);
      return Boolean(o && o.trust === "verified" && o.scamSignals.length === 0 && o.deadline >= DEMO_TODAY);
    },
    opportunity: (slug) => {
      const o = find(slug);
      return o && o.trust !== "warning" ? { title: o.title, programmeSlug: programmeSlugOf(o), deadline: o.deadline } : null;
    },
    course: (slug) => {
      try {
        const c = getCourse(slug);
        return c ? { title: c.title } : null;
      } catch {
        return null;
      }
    },
    role: (id) => {
      for (const f of FRAMEWORKS) {
        const r = f.roles.find((x) => x.id === id);
        if (r) return { name: r.name };
      }
      return null;
    },
  };
}

/** The readiness label computed by the deterministic diagnosis over the member's own evidence ledger. AI is not involved. */
export async function serverReadinessBand(userId: string, roleId: string): Promise<string | null> {
  const framework = FRAMEWORKS.find((f) => f.roles.some((r) => r.id === roleId));
  if (!framework) return null;
  try {
    return diagnose(framework, roleId, await loadEvidence(userId)).label;
  } catch {
    return null;
  }
}

export const serverShareDeps = (): ShareDeps => ({ catalogue: serverShareCatalogue(), readinessBand: serverReadinessBand });
