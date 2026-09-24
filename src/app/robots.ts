import type { MetadataRoute } from "next";

/** Demo build: disallow all crawling so fictional scholarships are never indexed. */
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", disallow: "/" }] };
}
