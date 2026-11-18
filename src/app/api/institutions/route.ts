import { GLOBAL_INSTITUTIONS } from "@/data/institutions-global";
export const dynamic = "force-static";
/** Public institution identity directory. No logos, signatures, or official stationery. */
export async function GET() {
  return Response.json({
    institutions: GLOBAL_INSTITUTIONS,
    status: "registry-matched-identity-only",
    officialStationeryAuthorized: false,
    count: GLOBAL_INSTITUTIONS.length,
  }, { headers: { "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400" } });
}
