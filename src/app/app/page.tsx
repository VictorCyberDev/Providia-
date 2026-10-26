import type { Metadata } from "next";
import { Suspense } from "react";
import { HomeSkeleton } from "@/components/home/HomeSkeleton";
import { HomeView } from "@/components/home/HomeView";
import { loadTwinPayload } from "@/lib/twin/server";

export const metadata: Metadata = { title: "Home" };
export const dynamic = "force-dynamic";

/**
 * Mission Control. The shell and skeleton are sent at once; the learner's own read models (career, learning, proof, practice) stream in behind
 * them. The loader takes no input: who the learner is comes only from their session, and a signed-out or failed read is shown as such.
 */
export default function HomePage() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <Home />
    </Suspense>
  );
}

async function Home() {
  return <HomeView server={await loadTwinPayload()} />;
}
