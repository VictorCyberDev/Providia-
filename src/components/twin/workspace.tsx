"use client";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Section } from "@/components/ui/Section";
import { ProgressRing } from "@/components/ui/ProgressRing";
import { HOME_LINKS } from "@/components/shell/nav";
import type { TwinProfile } from "@/domain/twin";

/**
 * "Your workspace": every product surface that is not a tab, always visible, so each is two taps from anywhere (Home, then the link).
 * The list is HOME_LINKS (src/components/shell/nav.ts), which the navigation tests check against the route manifest.
 */
export function WorkspaceLinks() {
  return (
    <Section id="workspace" title="Your workspace" surface="bare">
      <ul className="grid grid-cols-1 gap-x-4 sm:grid-cols-2 lg:grid-cols-1" data-testid="workspace-links">
        {HOME_LINKS.map((l) => {
          const Icon = l.icon;
          return (
            <li key={l.href}>
              <Link href={l.href} className="group flex min-h-11 items-center gap-3 rounded-md px-1 py-2 text-ink transition-colors hover:bg-surface-2 lg:px-3">
                <Icon aria-hidden className="size-5 shrink-0 text-ink-3" strokeWidth={1.9} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-[600] leading-5">{l.label}</span>
                  <span className="pv-meta block truncate">{l.hint}</span>
                </span>
                <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-3 transition-transform duration-200 group-hover:translate-x-0.5" />
              </Link>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

/** The quiet profile nudge: shown only while matching is possible and something is still missing. */
export function ProfileNudge({ profile }: { profile: TwinProfile }) {
  const first = profile.missing[0];
  if (!first || profile.blockers.length || profile.strengthPct === null) return null;
  return (
    <Link href={first.href} className="pv-press group flex items-center gap-3.5 rounded-lg px-1 py-2 text-ink transition-colors hover:bg-surface-2 lg:px-3" data-testid="profile-nudge">
      <ProgressRing value={profile.strengthPct / 100} size={44} stroke={4} label="Profile strength" />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-[600]">Profile {profile.strengthPct}% complete</span>
        <span className="block text-[13px] text-ink-3">Add your {first.label}</span>
      </span>
      <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-3 transition-transform duration-200 group-hover:translate-x-0.5" />
    </Link>
  );
}

