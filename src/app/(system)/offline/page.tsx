import type { Metadata } from "next";
import { OfflineView } from "@/components/system/OfflineView";

export const metadata: Metadata = { title: "You’re offline" };

/** Fully static: precached by public/sw.js (PRECACHE) and served as the navigation fallback. */
export const dynamic = "force-static";

export default function OfflinePage() {
  return <OfflineView />;
}
