import type { Metadata } from "next";
import { Suspense } from "react";
import { getRuntimeOpportunities } from "@/data/runtime";
import { ExploreView } from "@/components/explore/ExploreView";

export const metadata: Metadata = { title: "Explore" };

export const dynamic = "force-dynamic";

export default async function ExplorePage() {
  const opportunities = await getRuntimeOpportunities();
  return (
    <Suspense>
      <ExploreView opportunities={opportunities} />
    </Suspense>
  );
}
