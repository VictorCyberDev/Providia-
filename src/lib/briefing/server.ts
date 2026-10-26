import { adminDb } from "@/lib/collector/db";
import { loadAllSections } from "@/lib/control-room/loader";
import { loaderDeps } from "@/lib/control-room/server";
import { compileBriefing, type Briefing, type Interactions, type Pipeline } from "@/domain/briefing/compile";
import { call, leadsRpc, type Rpc } from "@/lib/partners/rpc";

/** Server only. Builds the briefing from the control room sections, the lead pipeline and the interaction counts. Any one part may fail without losing the rest. */
export async function buildBriefing(rpcIn?: Rpc): Promise<Briefing> {
  const rpc = rpcIn ?? (await leadsRpc());
  const unavailable: string[] = [];
  const [sections, pipeline, interactions] = await Promise.all([
    loadAllSections(loaderDeps(adminDb())).catch(() => { unavailable.push("Control room"); return []; }),
    call<Pipeline>(rpc, "leads_pipeline", {}).catch(() => null),
    call<Interactions>(rpc, "briefing_interactions", { p_days: 7 }).catch(() => null),
  ]);
  return compileBriefing({ asOf: new Date().toISOString(), sections, pipeline, interactions, unavailable });
}
