"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { flag } from "@/lib/flags";
import { useStore, type State } from "@/lib/store";
import { TranscriptAssistant } from "./TranscriptAssistant";

const selUser = (s: State) => s.user;

/** TRANSCRIPT_ASSISTANT_V1 gate: when off, the same step falls back to the ordinary Documents upload. */
export function TranscriptRoute({ id }: { id: string }) {
  const router = useRouter();
  const user = useStore(selUser);
  const on = flag("TRANSCRIPT_ASSISTANT_V1", { id: user?.id });
  useEffect(() => {
    if (!on) router.replace(`/app/vault?add=transcript&app=${encodeURIComponent(id)}`);
  }, [on, id, router]);
  return on ? <TranscriptAssistant appId={id} /> : null;
}
