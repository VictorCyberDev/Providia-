"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BadgeCheck, ChevronRight } from "lucide-react";
import { Skeleton } from "@/components/ui/States";
import type { PassportEvidenceItem } from "@/lib/intel/passport";
import { authHeader } from "@/lib/supabase/client";

/**
 * "Proof of skill": the learner's accepted mastery artifacts, read from GET /api/mastery/proof (a read model over the immutable
 * submission and decision rows). Nothing is copied into the Passport or stored here: the list is fetched for the signed-in owner,
 * kept in component state only, and is not shared with anyone. It is separate from the "ready / missing" counts, which describe
 * documents and facts, not skill.
 */
type State = { kind: "loading" } | { kind: "off"; reason: string } | { kind: "ready"; items: PassportEvidenceItem[] };

export function ProofOfSkill() {
  const [s, setS] = useState<State>({ kind: "loading" });
  useEffect(() => {
    let off = false;
    void (async () => {
      const res = await fetch("/api/mastery/proof", { headers: await authHeader(), cache: "no-store" }).catch(() => null);
      if (off) return;
      if (!res) return setS({ kind: "off", reason: "Could not reach Providia. Your proof is safe; try again later." });
      if (res.status === 401) return setS({ kind: "off", reason: "Sign in to see the work you have had accepted." });
      if (res.status === 503) return setS({ kind: "off", reason: "Proof of skill needs an account and is not available offline." });
      if (!res.ok) return setS({ kind: "off", reason: "Proof of skill could not be loaded right now." });
      const body = (await res.json().catch(() => null)) as { passportItems?: PassportEvidenceItem[] } | null;
      setS({ kind: "ready", items: Array.isArray(body?.passportItems) ? body.passportItems : [] });
    })();
    return () => {
      off = true;
    };
  }, []);

  return (
    <section className="mb-6" aria-labelledby="passport-proof" data-testid="passport-proof">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id="passport-proof" className="text-[15px] font-semibold text-ink">Proof of skill</h2>
        <Link href="/app/proof" className="text-[13px] font-semibold text-accent underline-offset-2 hover:underline">Open Proof</Link>
      </div>
      {s.kind === "loading" && <Skeleton className="h-20 rounded-[20px]" />}
      {s.kind === "off" && <p className="rounded-[20px] bg-surface px-4 py-4 text-[14px] leading-5 text-ink-3 shadow-1">{s.reason}</p>}
      {s.kind === "ready" && s.items.length === 0 && (
        <p className="rounded-[20px] bg-surface px-4 py-4 text-[14px] leading-5 text-ink-3 shadow-1">No accepted work yet. Finishing a course is not proof of skill; an accepted project or simulation is.</p>
      )}
      {s.kind === "ready" && s.items.length > 0 && (
        <ul className="overflow-hidden rounded-[20px] bg-surface shadow-1">
          {s.items.map((item, i) => (
            <li key={item.key} className={i ? "border-t border-line" : ""}>
              <Link href={item.href} className="flex min-h-[68px] items-center gap-3 px-4 py-3 hover:bg-surface-2 focus-visible:outline-offset-[-4px]">
                <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  <span className="block text-[15px] font-[600] text-ink">{item.label}</span>
                  <span className="mt-0.5 block text-[13px] leading-[18px] text-ink-3">{item.value}</span>
                  {item.note && <span className="mt-1 block text-[12px] leading-[17px] text-ink-3">{item.note}</span>}
                </span>
                <span className="flex shrink-0 items-center gap-1.5 text-[12px] font-semibold text-success"><BadgeCheck aria-hidden className="size-4" /> Accepted</span>
                <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-3" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-[12px] leading-[17px] text-ink-3">Private: only you see this, and it is not attached to any application unless you choose to. Accepted means it met Providia&apos;s rubric; it is not an external credential and does not mean a provider will accept it.</p>
    </section>
  );
}
