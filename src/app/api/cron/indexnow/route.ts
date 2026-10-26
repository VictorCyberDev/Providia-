// Scheduled entry point for IndexNow submission (pg_cron calls /api/cron/<job> for every job). Same handler, same secret check.
// Route segment config must be declared in this file (it cannot be re-exported).
export { POST } from "@/app/api/indexnow/route";
export const maxDuration = 120;
export const dynamic = "force-dynamic";
