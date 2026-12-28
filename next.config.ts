import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  // Camera and microphone are allowed for this site only (Vault scanning, speaking answers); never for embeds.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(), interest-cohort=()" },
];

const courseFiles = ["./content/courses/*.json", "./content/paths/*.json"];
const planFiles = ["./content/courses/_matrix/*.json"];
const interviewFiles = ["./content/interviews/*.json"];
const simulationFiles = ["./content/simulations/**/*.json"];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Authored curriculum and simulations are read from disk at request time; trace them into the server bundle.
  outputFileTracingIncludes: {
    // Keys are picomatch route globs, so wildcards (not [param] segments) are used.
    "/learn/**": [...courseFiles, ...planFiles],
    "/learn": courseFiles,
    "/careers/**": [...courseFiles, ...planFiles, ...simulationFiles],
    "/careers": [...courseFiles, ...planFiles, ...simulationFiles],
    "/skills": [...courseFiles, ...planFiles, ...simulationFiles],
    "/skills/**": [...courseFiles, ...planFiles, ...simulationFiles],
    "/app/learn/**": courseFiles,
    "/app/career/**": [...courseFiles, ...simulationFiles],
    "/api/learn/**": courseFiles,
    "/api/career/**": [...courseFiles, ...simulationFiles],
    "/api/public/**": [...courseFiles, ...planFiles, ...simulationFiles],
    "/sitemap.xml": [...courseFiles, ...planFiles, ...simulationFiles],
    "/sitemaps/**": [...courseFiles, ...planFiles, ...simulationFiles],
    "/feeds/**": [...courseFiles, ...planFiles, ...simulationFiles],
    "/api/indexnow": [...courseFiles, ...planFiles, ...simulationFiles],
    "/api/cron/indexnow": [...courseFiles, ...planFiles, ...simulationFiles],
    "/app/proof/**": [...simulationFiles, ...courseFiles],
    "/api/mastery/**": [...simulationFiles, ...courseFiles],
    "/app/launch/**": [...interviewFiles, ...courseFiles],
    "/api/launch/**": [...interviewFiles, ...courseFiles],
    "/admin/control-room": [...courseFiles, ...planFiles],
    "/api/admin/control-room/**": [...courseFiles, ...planFiles],
    "/app": [...courseFiles, ...simulationFiles, ...interviewFiles],
    "/app/twin": [...courseFiles, ...simulationFiles, ...interviewFiles],
    "/today": [...courseFiles, ...simulationFiles],
    "/today/**": [...courseFiles, ...simulationFiles],
    "/newsroom": [...courseFiles, ...simulationFiles],
    "/newsroom/**": [...courseFiles, ...simulationFiles],
    "/app/today": [...courseFiles, ...simulationFiles],
    "/api/today/**": [...courseFiles, ...simulationFiles],
    "/api/cron/authority/**": [...courseFiles, ...simulationFiles],
    "/embed/**": courseFiles,
    "/partners/**": courseFiles,
    "/competencies/**": [...courseFiles, ...planFiles, ...simulationFiles],
  },
  async redirects() {
    return [
      { source: "/opportunities/research-intake-200-033-globe-erasmus-mundus-global-change-ecology-2027", destination: "/opportunities/globe-global-change-ecology", permanent: true },
      { source: "/opportunities/research-intake-200-030-glodep-erasmus-mundus-global-development-policy-2027", destination: "/opportunities/glodep-global-development-policy", permanent: true },
      { source: "/opportunities/densys-erasmus-mundus-smart-energy-systems-2027", destination: "/opportunities/densys-smart-energy-systems", permanent: true },
      { source: "/opportunities/emildai-erasmus-mundus-law-data-and-ai-2027", destination: "/opportunities/emildai-law-data-ai", permanent: true },
      { source: "/opportunities/research-intake-200-047-replay-erasmus-mundus-game-design-2027", destination: "/opportunities/replay-erasmus-mundus-game-design-2027", permanent: true },
      { source: "/opportunities/research-intake-200-044-euroculture-erasmus-mundus-cultural-studies-2027", destination: "/opportunities/euroculture", permanent: true },
      { source: "/opportunities/european-master-in-law-and-economics-2027-28", destination: "/opportunities/emle-law-economics", permanent: true },
      { source: "/opportunities/research-intake-200-042-docnomadsplus-erasmus-mundus-documentary-film-2027", destination: "/opportunities/docnomadsplus-documentary-film", permanent: true },
      { source: "/opportunities/research-intake-200-045-resound-erasmus-mundus-sound-and-media-2027", destination: "/opportunities/resound-sound-media", permanent: true },
      { source: "/opportunities/research-intake-200-028-europubhealth-european-public-health-master-scholarship-2027", destination: "/opportunities/europubhealth-plus", permanent: true },
      { source: "/opportunities/research-intake-200-037-clmce-erasmus-mundus-children-s-literature-media-and-culture-2027", destination: "/opportunities/clmce-childrens-literature-media", permanent: true },
      { source: "/opportunities/research-intake-200-039-biopham-erasmus-mundus-pharmaceutical-materials-2027", destination: "/opportunities/biopham-pharmaceutical-materials-science", permanent: true },
      { source: "/opportunities/swedish-institute-scholarships-2027-for-global-professionals-for-masters-level-s", destination: "/opportunities/swedish-institute-scholarship-for-global-professionals-2027", permanent: true },
      { source: "/opportunities/bridging-divides-graduate-student-stipend-program-2027", destination: "/opportunities/bridging-divides-graduate-student-stipend-program", permanent: true },
      { source: "/opportunities/aspire-leaders-program-2026-cohort-4", destination: "/opportunities/2027-aspire-leaders-program", permanent: true },
      { source: "/opportunities/tiktok-youth-council-2027", destination: "/opportunities/tiktok-youth-council", permanent: true },
      { source: "/opportunities/knust-educational-pathways-international-2027", destination: "/opportunities/knust-educational-pathways-international", permanent: true },
      { source: "/opportunities/knust-fondazione-edu-2027", destination: "/opportunities/knust-fondazione-edu", permanent: true },
      { source: "/opportunities/finnish-dinner-date-2027", destination: "/opportunities/finnish-dinner-date", permanent: true },
      { source: "/opportunities/the-human-thread-grant-2026", destination: "/opportunities/the-human-thread-grant", permanent: true },
      { source: "/opportunities/better-futures-fellowship-2027", destination: "/opportunities/better-futures-fellowship", permanent: true },
      { source: "/opportunities/epfl-summer-internship-2027", destination: "/opportunities/epfl-summer-internship", permanent: true },
      { source: "/opportunities/milliman-opportunity-non-us-2027", destination: "/opportunities/milliman-opportunity-non-us", permanent: true },
      { source: "/opportunities/milliman-opportunity-us-2027", destination: "/opportunities/milliman-opportunity-us", permanent: true },
      { source: "/opportunities/university-of-vienna-faculty-of-law-fellowship-programme-2027", destination: "/opportunities/university-of-vienna-faculty-of-law-fellowship-programme", permanent: true },
      { source: "/opportunities/purdue-university-summer-undergraduate-research-fellowship-2027", destination: "/opportunities/purdue-university-summer-undergraduate-research-fellowship", permanent: true },
    ];
  },
  // IndexNow needs its key file at the site root; the route answers 404 unless the key matches INDEXNOW_KEY.
  async rewrites() {
    return [{ source: "/:key([A-Za-z0-9-]{8,128}).txt", destination: "/api/indexnow/key/:key" }];
  },
  devIndicators: false,
  reactStrictMode: true,
  async headers() {
    return [
      // Every page EXCEPT /embed/** keeps the full set, including X-Frame-Options: DENY. Embed responses set their own
      // Content-Security-Policy (frame-ancestors etc.), Referrer-Policy and Permissions-Policy in the route handler.
      { source: "/((?!embed/).*)", headers: securityHeaders },
      { source: "/embed/:path*", headers: [{ key: "X-Content-Type-Options", value: "nosniff" }] },
      // Public index pages are identical for every visitor (no cookies, no session): let a CDN cache them briefly.
      { source: "/:path(learn|skills|careers|providers|learn/paths)", headers: [{ key: "Cache-Control", value: "public, max-age=0, s-maxage=300, stale-while-revalidate=3600" }] },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
};

export default nextConfig;
