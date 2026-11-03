import type { Metadata } from "next";
import { ExploreEntry } from "@/components/explore/ExploreEntry";

export const metadata: Metadata = { title: "Scholarships" };

export default function ExplorePage() {
  return <ExploreEntry />;
}
