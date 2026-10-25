import { careerDeps } from "./deps";
import type { CareerOverview } from "./overview";
import { careerBackendReady, pageSession } from "./runtime";
import { loadCareerOverview } from "./service";
import type { Session } from "./api";

/** What a career page knows about the viewer. Role browsing stays readable in every state; personal views need an account. */
export type CareerPage =
  | { kind: "off" }
  | { kind: "signed-out" }
  | { kind: "error" }
  | { kind: "ok"; session: Session; overview: CareerOverview };

export async function loadCareerPage(): Promise<CareerPage> {
  if (!careerBackendReady()) return { kind: "off" };
  try {
    const session = await pageSession();
    if (!session) return { kind: "signed-out" };
    return { kind: "ok", session, overview: await loadCareerOverview(session.userId, session.goals, careerDeps(), { persist: true }) };
  } catch (e) {
    console.error("career page load failed", e instanceof Error ? e.message : "unknown error");
    return { kind: "error" };
  }
}
