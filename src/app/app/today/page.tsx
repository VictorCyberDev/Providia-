import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/PageHeader";
import { adminDb } from "@/lib/collector/db";
import { currentLearner, learnBackendReady } from "@/lib/learn/auth";
import { contextFromState } from "@/lib/today/context";
import { personalEdition } from "@/lib/today/personal";
import type { State } from "@/lib/store";
import { LocalToday } from "./_components/LocalToday";
import { PersonalView } from "./_components/PersonalView";

export const metadata: Metadata = { title: "Today" };
export const dynamic = "force-dynamic";

async function learning(uid: string): Promise<{ enrolled: string[]; completed: string[] }> {
  try {
    const { learnDeps } = await import("@/lib/learn/runtime");
    const store = learnDeps().store;
    const [e, c] = await Promise.all([store.enrollments(uid), store.certificates(uid)]);
    return { enrolled: e.map((x) => x.slug), completed: c.filter((x) => x.status === "valid").map((x) => x.slug) };
  } catch {
    return { enrolled: [], completed: [] };
  }
}

export default async function TodayForYou() {
  const subtitle = "What changed, what closes soon and what is newly verified, for you. Compiled on our server from your own saved list and the interests you chose. Nothing from this page is stored or shared.";
  const header = <PageHeader title="Today" subtitle={subtitle} action={<Link href="/today" className="text-[15px] font-semibold text-accent-soft-ink hover:underline">Public edition</Link>} />;
  const learner = learnBackendReady() ? await currentLearner() : null;
  if (!learner) return <>{header}<LocalToday /></>;
  let state: Partial<State> | null = null;
  try {
    const { data } = await adminDb().from("user_state").select("state").eq("user_id", learner.id).maybeSingle();
    state = (data?.state as Partial<State> | undefined) ?? null;
  } catch {
    return <>{header}<p className="rounded-lg bg-surface p-4 text-[15px] text-ink-2 shadow-1">Today is temporarily unavailable. Your data is safe; try again in a moment.</p></>;
  }
  return <>{header}<PersonalView edition={personalEdition(contextFromState(state, await learning(learner.id)))} /></>;
}
