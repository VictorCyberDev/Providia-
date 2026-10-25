// Scheduled entry point for partner/referral evaluation (pg_cron calls /api/cron/<job> for every job).
export const maxDuration = 120;
export const dynamic = "force-dynamic";
export { POST, GET } from "@/app/api/partners/cron/[job]/route";
