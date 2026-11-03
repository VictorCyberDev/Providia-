"use client";
import { Suspense } from "react";
import { flag } from "@/lib/flags";
import { useStore, type State } from "@/lib/store";
import { ExploreView } from "./ExploreView";
import { ScholarshipsHome } from "./ScholarshipsHome";

const selUid = (s: State) => s.user?.id;

/** Flag switch for /app/explore: off = the existing Explore, on = For You / Saved / Browse. */
export function ExploreEntry() {
  const uid = useStore(selUid);
  return flag("VISUAL_OPPORTUNITIES_V1", { id: uid }) ? <ScholarshipsHome /> : <Suspense><ExploreView /></Suspense>;
}
