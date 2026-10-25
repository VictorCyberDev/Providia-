// Scheduled entry point for IndexNow submission (pg_cron calls /api/cron/<job> for every job). Same handler, same secret check.
export { POST, maxDuration, dynamic } from "@/app/api/indexnow/route";
