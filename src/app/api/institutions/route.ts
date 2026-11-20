import { GLOBAL_INSTITUTIONS } from "@/data/institutions-global";
export const dynamic = "force-static";
/** Identity directory: a shortlist, never official logos or institution-issued stationery. */
export async function GET() {
  return Response.json({
    institutions: GLOBAL_INSTITUTIONS,
    status: "identity-research-only",
    officialStationeryAuthorized: false,
    count: GLOBAL_INSTITUTIONS.length,
    counts: {
      registryExact: GLOBAL_INSTITUTIONS.filter((x) => x.verification === "registry-exact").length,
      registryCandidate: GLOBAL_INSTITUTIONS.filter((x) => x.verification === "registry-candidate").length,
      officialSiteIdentified: GLOBAL_INSTITUTIONS.filter((x) => x.verification === "official-site-identified").length,
      researchPending: GLOBAL_INSTITUTIONS.filter((x) => x.verification === "research-pending").length,
    },
  }, { headers: { "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400" } });
}
