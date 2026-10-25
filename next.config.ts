import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  // Camera and microphone are allowed for this site only (Vault scanning, speaking answers); never for embeds.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(), interest-cohort=()" },
];

const courseFiles = ["./content/courses/*.json", "./content/paths/*.json"];
const simulationFiles = ["./content/simulations/**/*.json"];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Authored curriculum and simulations are read from disk at request time; trace them into the server bundle.
  outputFileTracingIncludes: {
    // Keys are picomatch route globs, so wildcards (not [param] segments) are used.
    "/learn/**": courseFiles,
    "/learn": courseFiles,
    "/careers/**": courseFiles,
    "/careers": courseFiles,
    "/skills/**": courseFiles,
    "/app/learn/**": courseFiles,
    "/app/career/**": courseFiles,
    "/api/learn/**": courseFiles,
    "/api/career/**": courseFiles,
    "/api/public/**": courseFiles,
    "/sitemap.xml": courseFiles,
    "/sitemaps/**": courseFiles,
    "/app/proof/**": [...simulationFiles, ...courseFiles],
    "/api/mastery/**": [...simulationFiles, ...courseFiles],
  },
  // IndexNow needs its key file at the site root; the route answers 404 unless the key matches INDEXNOW_KEY.
  async rewrites() {
    return [{ source: "/:key([A-Za-z0-9-]{8,128}).txt", destination: "/api/indexnow/key/:key" }];
  },
  devIndicators: false,
  reactStrictMode: true,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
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
