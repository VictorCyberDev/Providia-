"use client";

import Link from "next/link";
import { Bookmark, BookmarkCheck, ExternalLink } from "lucide-react";
import { Badge, type Tone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { levelLabel } from "@/domain/career/evidence";
import type { CareerMatch, SkillAssessment } from "@/domain/launch/match";
import type { CareerOpportunity } from "@/domain/launch/opportunity";
import { hasDeadline } from "@/domain/launch/opportunity";
import { formatDate } from "@/lib/format";

const ELIG: Record<CareerMatch["eligibility"]["state"], { label: string; tone: Tone }> = {
  eligible: { label: "Eligible on current checks", tone: "success" },
  likely: { label: "Possibly eligible, read the official page", tone: "warning" },
  "cannot-tell": { label: "Add details to check eligibility", tone: "neutral" },
  "not-eligible": { label: "Not open to you", tone: "danger" },
};
const QUAL: Record<CareerMatch["qualification"]["state"], { label: string; tone: Tone }> = {
  qualified: { label: "Evidence meets the must-have skills", tone: "success" },
  almost: { label: "Almost there", tone: "info" },
  "not-yet": { label: "Not yet", tone: "neutral" },
  unknown: { label: "Skills not stated", tone: "neutral" },
};
const FIT: Record<CareerMatch["preferences"]["band"], string> = { strong: "Matches your preferences", good: "Mostly matches your preferences", mixed: "Mixed fit with your preferences", limited: "Little match with your preferences", unknown: "Preferences can’t be compared yet" };
const SKILL_STATUS: Record<SkillAssessment["status"], string> = { met: "Met", building: "Building", "claimed-only": "Claimed only", "no-evidence": "No evidence" };

function SkillRow({ s }: { s: SkillAssessment }) {
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-[14px] leading-5">
      <span className="text-ink">{s.name}</span>
      <span className="text-ink-3">
        asks {levelLabel(s.required).toLowerCase()} · you: {levelLabel(s.level).toLowerCase()} · <strong className="font-[600] text-ink-2">{SKILL_STATUS[s.status]}</strong>
      </span>
    </li>
  );
}

/** One career opportunity with each dimension kept separate and explained. Nothing here is a chance of being selected. */
export function OpportunityCard({ c, m, saved, hasApplication, showQualification, onSave, onStart }: { c: CareerOpportunity; m: CareerMatch; saved: boolean; hasApplication: boolean; showQualification: boolean; onSave: () => void; onStart: () => void }) {
  const o = c.o;
  const elig = ELIG[m.eligibility.state];
  const qual = QUAL[m.qualification.state];
  const rules = m.eligibility.rules;
  const met = rules.filter((r) => r.state === "eligible").length;
  const open = m.lifecycle.open;
  return (
    <li className="rounded-lg bg-surface p-4 shadow-1 sm:p-5" data-testid="launch-opportunity" data-opportunity={o.id} data-bucket={m.bucket}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-[700] uppercase tracking-[0.07em] text-ink-3">{c.kindLabel} · {o.provider}</p>
          <h3 className="mt-1 text-[17px] font-[650] leading-6 text-ink">
            <Link href={`/app/s/${o.slug}`} className="hover:underline">{o.shortTitle || o.title}</Link>
          </h3>
          <p className="mt-1 text-[14px] leading-5 text-ink-3">
            {m.lifecycle.label}
            {hasDeadline(o) && open ? ` · closes ${formatDate(o.deadline)}` : ""}
            {!open && hasDeadline(o) ? ` · closed ${formatDate(o.deadline)}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge tone={elig.tone}>{elig.label}</Badge>
          {showQualification && <Badge tone={qual.tone}>{qual.label}</Badge>}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {open && (
          <Button type="button" size="md" className="min-h-[46px]" variant={hasApplication ? "secondary" : "primary"} onClick={onStart}>
            {hasApplication ? "Open application" : "Start application"}
          </Button>
        )}
        <Button type="button" size="md" className="min-h-[46px]" variant="quiet" icon={saved ? <BookmarkCheck /> : <Bookmark />} onClick={onSave} aria-pressed={saved}>
          {saved ? "Saved" : "Save"}
        </Button>
        <a href={o.officialUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-sm px-4 text-[15px] font-semibold text-ink hover:bg-surface-2 [&_svg]:size-4">
          Official page <ExternalLink aria-hidden />
        </a>
      </div>

      <details className="mt-3 group">
        <summary className="min-h-6 cursor-pointer py-1 text-[14px] font-[600] text-accent-soft-ink">Why this result, dimension by dimension</summary>
        <div className="mt-3 space-y-4 text-[14px] leading-5 text-ink-2">
          <section aria-label="Eligibility">
            <h4 className="font-[650] text-ink">Eligibility <span className="font-[500] text-ink-3">(hard requirements against what you told us)</span></h4>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {m.eligibility.reasons.map((r, i) => (
                <li key={i}>{r.text}{r.source === "your-profile" ? " (from your profile)" : ""}</li>
              ))}
              {met > 0 && <li>{met} requirement{met === 1 ? "" : "s"} checked and met.</li>}
              {!m.eligibility.reasons.length && met === 0 && <li>Nothing to check yet.</li>}
            </ul>
          </section>

          {showQualification ? (
            <>
              <section aria-label="Qualification">
                <h4 className="font-[650] text-ink">Qualification <span className="font-[500] text-ink-3">(skills against your evidence)</span></h4>
                {m.qualification.stated ? (
                  <>
                    {m.qualification.hard.length > 0 && (
                      <>
                        <p className="mt-1 text-ink-3">Must-have</p>
                        <ul className="mt-1 space-y-1">{m.qualification.hard.map((s) => <SkillRow key={s.skill} s={s} />)}</ul>
                      </>
                    )}
                    {m.qualification.preferred.length > 0 && (
                      <>
                        <p className="mt-2 text-ink-3">Preferred (never blocks you)</p>
                        <ul className="mt-1 space-y-1">{m.qualification.preferred.map((s) => <SkillRow key={s.skill} s={s} />)}</ul>
                      </>
                    )}
                    {!m.qualification.hard.length && !m.qualification.preferred.length && <p className="mt-1">The official page lists no specific skills.</p>}
                  </>
                ) : (
                  <p className="mt-1">{m.qualification.reasons[0]}</p>
                )}
                {c.requirements.statedSkillsText && <p className="mt-2 text-ink-3">The official page says: “{c.requirements.statedSkillsText}”</p>}
              </section>
              <section aria-label="Demonstrated skills">
                <h4 className="font-[650] text-ink">Demonstrated <span className="font-[500] text-ink-3">(shown through accepted work)</span></h4>
                <p className="mt-1">{m.demonstrated.skills.length ? m.demonstrated.skills.map((s) => s.name).join(", ") : "None of the skills this asks for are demonstrated yet."}</p>
              </section>
            </>
          ) : (
            <p className="text-ink-3">Sign in to compare the skills this asks for with your evidence.</p>
          )}

          <section aria-label="Preferences">
            <h4 className="font-[650] text-ink">Your preferences <span className="font-[500] text-ink-3">(never decide eligibility)</span></h4>
            <p className="mt-1">{FIT[m.preferences.band]}.</p>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {m.preferences.factors.filter((f) => f.value !== "match").map((f) => (
                <li key={f.key}>{f.label}: {f.reason}</li>
              ))}
            </ul>
          </section>

          <section aria-label="Readiness">
            <h4 className="font-[650] text-ink">Application readiness <span className="font-[500] text-ink-3">(documents you already have)</span></h4>
            <p className="mt-1">
              {m.readiness == null ? "Not checked." : !m.readiness.known ? "The official page lists no requirements Providia could record, so readiness is unknown. Check it." : `${m.readiness.covered} of ${m.readiness.total} ready${m.readiness.missing.length ? `. Still to do: ${m.readiness.missing.join(", ")}.` : "."}`}
            </p>
          </section>

          {m.priority && (
            <section aria-label="Priority">
              <h4 className="font-[650] text-ink">When to look at it</h4>
              <ul className="mt-1 list-disc space-y-1 pl-5">{m.priority.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
            </section>
          )}
        </div>
      </details>
    </li>
  );
}
