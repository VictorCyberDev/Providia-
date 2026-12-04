import type { NextConfig } from "next";
import { STAGE_ROBOTS_HEADER, stagingDiscovery } from "./src/lib/staging-discovery";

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
  // IndexNow needs its key file at the site root; the route answers 404 unless the key matches INDEXNOW_KEY.
  async rewrites() {
    return [{ source: "/:key([A-Za-z0-9-]{8,128}).txt", destination: "/api/indexnow/key/:key" }];
  },
  devIndicators: false,
  reactStrictMode: true,
  async headers() {
    return [
      ...(stagingDiscovery() ? [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: STAGE_ROBOTS_HEADER }] }] : []),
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
