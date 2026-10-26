/**
 * The scheduled-job secret check, shared by the collector cron route. It is the same constant-time, fixed-length comparison as the other cron routes
 * (SHA-256 of both sides, then timingSafeEqual); the implementation lives in one place and is re-exported here so the collector route does not have to
 * import from a feature folder (a test pins that the collector cron route stays independent of the other workstreams).
 */
export { cronSecretOk } from "@/lib/growth/auth";
