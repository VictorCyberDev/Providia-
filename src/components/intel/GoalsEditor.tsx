"use client";
import { Banknote, Globe2, Receipt, Target } from "lucide-react";
import { Group } from "@/components/ui/Card";
import { Chip, Segmented } from "@/components/ui/Segmented";
import { SwitchRow } from "@/components/account/Rows";
import { getOpportunities } from "@/data";
import { destinationsOf } from "@/data/global";
import { track } from "@/lib/analytics";
import { GOAL_OPTS } from "@/lib/intel/goals";
import { setState, useHydrated, useStore, type ProfileConstraints, type State } from "@/lib/store";
import type { OpportunityType } from "@/data/types";

const selGoals = (s: State) => s.profile.goals;
const selConstraints = (s: State) => s.profile.constraints;
const I = { strokeWidth: 1.8, "aria-hidden": true } as const;
const EMPTY: OpportunityType[] = [];
const NONE: ProfileConstraints = {};

const patchProfile = (fn: (p: State["profile"]) => Partial<State["profile"]>) => setState((s) => ({ ...s, profile: { ...s.profile, ...fn(s.profile) } }));

/**
 * Goals and preferences: what the student is looking for and their hard limits. Optional: nothing here blocks
 * matching, and an empty answer means "no preference", never a guess. Stored in the existing synced profile.
 */
export function GoalsEditor() {
  const hydrated = useHydrated();
  const goals = useStore(selGoals) ?? EMPTY;
  const c = useStore(selConstraints) ?? NONE;
  const destinations = destinationsOf(getOpportunities());
  if (!hydrated) return null;

  const toggleGoal = (g: OpportunityType) => {
    const on = !goals.includes(g);
    if (on) track("goal_added");
    patchProfile((p) => ({ goals: on ? [...(p.goals ?? []), g] : (p.goals ?? []).filter((x) => x !== g) }));
  };
  const setC = (patch: Partial<ProfileConstraints>) => patchProfile((p) => ({ constraints: { ...(p.constraints ?? {}), ...patch } }));
  const dest = c.destinations ?? [];

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="g-goals" className="flex flex-col gap-3">
        <h2 id="g-goals" className="flex items-center gap-2 px-1 text-[17px] font-[650] text-ink">
          <Target {...I} className="size-[18px]" /> What are you looking for?
        </h2>
        <p className="-mt-1 px-1 text-[14px] leading-5 text-ink-3">Pick any. Matches that fit your goals rank higher, and Providia tells you why.</p>
        <div className="flex flex-wrap gap-2">
          {GOAL_OPTS.map((g) => (
            <Chip key={g.value} active={goals.includes(g.value)} onClick={() => toggleGoal(g.value)}>
              {g.label}
            </Chip>
          ))}
        </div>
      </section>

      <section aria-labelledby="g-where" className="flex flex-col gap-3">
        <h2 id="g-where" className="flex items-center gap-2 px-1 text-[17px] font-[650] text-ink">
          <Globe2 {...I} className="size-[18px]" /> Where would you go?
        </h2>
        <p className="-mt-1 px-1 text-[14px] leading-5 text-ink-3">Leave empty for anywhere. Countries come from the opportunities Providia tracks.</p>
        <div className="flex flex-wrap gap-2">
          {destinations.slice(0, 18).map((d) => (
            <Chip key={d.value} active={dest.includes(d.value)} onClick={() => setC({ destinations: dest.includes(d.value) ? dest.filter((x) => x !== d.value) : [...dest, d.value] })}>
              {d.label}
            </Chip>
          ))}
          <Chip active={dest.length === 0} onClick={() => setC({ destinations: [] })}>
            Anywhere
          </Chip>
        </div>
      </section>

      <Group title="Limits">
        <SwitchRow
          icon={<Banknote {...I} />}
          label="Full funding only"
          description="Partially funded awards rank lower, with the reason shown"
          checked={Boolean(c.fullFundingOnly)}
          onChange={(v) => setC({ fullFundingOnly: v })}
        />
        <SwitchRow
          icon={<Receipt {...I} />}
          label="No application fees"
          description="Saved for when listings record fees; Providia doesn’t track fees yet"
          checked={Boolean(c.noApplicationFees)}
          onChange={(v) => setC({ noApplicationFees: v })}
        />
      </Group>

      <section aria-labelledby="g-mode" className="flex flex-col gap-2.5 px-1">
        <h2 id="g-mode" className="text-[15px] font-[650] text-ink">Online or in person</h2>
        <Segmented
          label="Online or in person"
          value={c.mode ?? "any"}
          onChange={(v) => setC({ mode: v })}
          options={[
            { value: "any", label: "Either" },
            { value: "online", label: "Online" },
            { value: "in-person", label: "In person" },
          ]}
        />
      </section>
    </div>
  );
}
