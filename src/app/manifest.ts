import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Providia",
    short_name: "Providia",
    description: "Find, check and apply for scholarships — with scam protection and honest AI help.",
    start_url: "/app?source=pwa",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "portrait",
    background_color: "#f5f6f4",
    theme_color: "#0a7a5a",
    categories: ["education", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Explore", url: "/app/explore", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Applications", url: "/app/applications", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Scam check", url: "/check", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
