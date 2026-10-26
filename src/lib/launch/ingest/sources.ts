import type { CareerSource } from "@/domain/launch/ingest";

/**
 * Career sources: employers' and programmes' OWN pages that state the facts as schema.org JobPosting JSON-LD (see
 * src/domain/launch/ingest.ts for exactly what is read and what is never inferred).
 *
 * NO LIVE CAREER SOURCE IS CONNECTED YET. This list is empty on purpose. Real sources were probed from the build environment and none
 * could be verified as both permitted and useful (see docs/LAUNCH.md, "What was tested"): the public employer job-board APIs that
 * were reachable do not state a closing date or requirements, and a posting without a stated closing date is rejected by design.
 * Nothing is seeded and no listing is invented.
 *
 * To connect one, the owner adds an entry below ONLY after checking, and recording in `permission.basis`:
 *   - the page is the provider's own (not a job board or aggregator),
 *   - the provider's terms or an official feed/API documentation allow reading it, and its robots.txt allows the path
 *     (the adapter also enforces robots.txt on every run),
 *   - the page actually carries a JobPosting with `validThrough`.
 * Then add `career-ingest` to the cron routes (docs/integration/launch.md). Example shape (not a real source, do not enable):
 *
 *   {
 *     id: "example-provider",
 *     provider: "Example Provider Ltd",              // must equal hiringOrganization.name on the pages
 *     pages: ["https://careers.example-provider.org/graduate-programme-2027"],
 *     listingUrl: "https://careers.example-provider.org/",
 *     allowJobs: false,
 *     permission: { checkedOn: "2026-10-25", basis: "Terms section 4 permits reading public postings; robots.txt allows /graduate-programme-2027." },
 *   }
 */
export const CAREER_SOURCES: CareerSource[] = [];
