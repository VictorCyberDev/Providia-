"use client";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { GlobalInstitution } from "@/data/institutions-global";
import { BadgeCheck, Building2, GraduationCap, Plus, Stamp } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SampleTag } from "@/components/ui/Badge";
import { TextArea, TextField } from "@/components/ui/Field";
import { Switch } from "@/components/ui/Switch";
import { toast } from "@/components/ui/Toast";
import { Cue, SubHeader } from "@/components/workspace/ui";
import { findLetterhead, searchLetterheads, type Letterhead } from "@/data/letterheads";
import { countryName } from "@/data";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";
import { claimLetterhead, requestLetterhead, resolveLetterhead, setLetterheadQuota, useLetterheadQuota, useLetterheads } from "@/lib/letterheads";
import Link from "next/link";
import { useStore, type LetterDetails, type LetterDraft, type State } from "@/lib/store";

const selTierLd = (s: State) => s.plan.tier;
import { Crest, OfficialLetterhead } from "./Letterhead";
import { defaultDetails, splitLines, updateLetter } from "./model";

/* ---------------- Letter details: university (official letterhead), recipient and addresses ---------------- */

export function DetailsStep({ letter, opp, back }: { letter: LetterDraft; opp?: { provider: string; title: string } | null; back: string }) {
  const library = useLetterheads();
  const isPlus = useStore(selTierLd) === "plus";
  const quota = useLetterheadQuota();
  const [d, setD] = useState<LetterDetails>(() => {
    const init = defaultDetails(letter, opp);
    // Plus: pre-select the university's letterhead when we already know it.
    const hit = isPlus && !init.letterheadId ? findLetterhead(library, init.university) : undefined;
    return hit && !hit.partial ? { ...init, letterheadId: hit.id, letterhead: hit, university: hit.institution } : init;
  });
  const [focused, setFocused] = useState(false);
  const [countryFilter, setCountryFilter] = useState("");
  const [registryInstitutions, setRegistryInstitutions] = useState<GlobalInstitution[]>([]);
  useEffect(() => {
    let mounted = true;
    fetch("/api/institutions", { cache: "force-cache" })
      .then((r) => r.ok ? r.json() : null)
      .then((data: { institutions?: GlobalInstitution[] } | null) => { if (mounted) setRegistryInstitutions(data?.institutions ?? []); })
      .catch(() => {});
    return () => { mounted = false; };
  }, []);
  const [claiming, setClaiming] = useState<string | null>(null);
  const [outOfFree, setOutOfFree] = useState(false);
  const set = (patch: Partial<LetterDetails>) => setD((x) => ({ ...x, ...patch }));
  const lh = resolveLetterhead(d, library);
  const countries = useMemo(() => [...new Set([...library.map((x) => x.country), ...registryInstitutions.map((x) => x.country)])].sort((a, b) => countryName(a).localeCompare(countryName(b))), [library, registryInstitutions]);
  const matches = useMemo(() => (lh ? [] : searchLetterheads(countryFilter ? library.filter((x) => x.country === countryFilter) : library, d.university)), [library, d.university, lh, countryFilter]);
  const registryMatches = useMemo(() => {
    const term = d.university.trim().toLowerCase();
    if (lh || matches.length || term.length < 2) return [];
    return registryInstitutions.filter((x) => (!countryFilter || x.country === countryFilter) && x.institution.toLowerCase().includes(term)).slice(0, 8);
  }, [registryInstitutions, d.university, lh, matches.length, countryFilter]);
  const notFound = !lh && d.university.trim().length >= 3 && matches.length === 0 && registryMatches.length === 0;
  const canNext = d.recipient.trim().length > 1 && (!d.inUniversity || d.university.trim().length > 1);
  const freeLeft = quota ? Math.max(0, quota.limit - quota.used) : null;

  const apply = (l: Letterhead) => {
    set({ letterheadId: l.id, letterhead: l, university: l.institution, universityAddress: l.addressLines.join("\n"), blankLetterhead: false });
    setFocused(false);
  };

  const pick = async (l: Letterhead) => {
    haptic("select");
    if (isPlus && !l.partial) return apply(l);
    // Free: the server counts it (3 letters a month) and sends the full letterhead.
    setClaiming(l.id);
    const r = await claimLetterhead(l.id, letter.id);
    setClaiming(null);
    if (r.ok) {
      apply(r.letterhead);
      if (typeof r.used === "number") setLetterheadQuota(r.used, r.limit ?? 3);
      return;
    }
    if (r.reason === "free-letterheads") {
      setOutOfFree(true);
      if (typeof r.used === "number") setLetterheadQuota(r.used, r.limit ?? 3);
      setFocused(false);
      return;
    }
    toast(r.reason === "offline" ? "You’re offline. Try again when you’re connected." : "Couldn’t add the letterhead. Try again.", { tone: "error" });
  };

  const save = (stage: LetterDraft["stage"]) =>
    updateLetter(letter.id, (l) => ({
      ...l,
      details: {
        ...d,
        university: d.university.trim(),
        department: d.department.trim(),
        universityAddress: d.universityAddress.trim(),
        recipient: d.recipient.trim(),
        recipientAddress: d.recipientAddress.trim(),
        blankLetterhead: lh ? false : d.blankLetterhead,
      },
      stage,
      step: stage === "questions" ? (l.step ?? 0) : l.step,
    }));

  return (
    <div className="mx-auto max-w-xl">
      <SubHeader
        title="Recommendation letter"
        subtitle="Letter details"
        back={back}
        right={
          <Button variant="text" size="sm" onClick={() => save("template")}>
            Previous
          </Button>
        }
      />
      <form
        className="flex flex-col gap-8"
        onSubmit={(e) => {
          e.preventDefault();
          if (canNext) save("questions");
        }}
      >
        <div>
          <h2 className="text-[28px] font-[720] leading-[33px] tracking-[-0.03em] text-ink">Prepare your recommendation letter</h2>
          <p className="mt-2 text-[16px] leading-[23px] text-ink-3">Select a university. Authorized stationery is available where supported; otherwise use a clearly identified typed draft for your referee to review and sign.</p>
        </div>

        <section className="flex flex-col gap-4" aria-labelledby="from-h">
          <h3 id="from-h" className="text-[17px] font-[650] text-ink">
            From
          </h3>
          <div role="radiogroup" aria-label="Are you at a university?" className="grid grid-cols-2 gap-2">
            {[
              { v: true, label: "At university", icon: <GraduationCap /> },
              { v: false, label: "Not at uni", icon: <Building2 /> },
            ].map((o) => (
              <button
                key={String(o.v)}
                type="button"
                role="radio"
                aria-checked={d.inUniversity === o.v}
                onClick={() => (haptic("select"), set({ inUniversity: o.v }))}
                className={cn(
                  "pv-press flex min-h-12 items-center gap-2.5 rounded-md bg-surface px-3.5 text-left text-[15px] font-semibold shadow-1 transition-shadow duration-150 [&_svg]:size-[18px] [&_svg]:shrink-0",
                  d.inUniversity === o.v ? "text-ink shadow-[inset_0_0_0_2px_var(--pv-accent)]" : "text-ink-2",
                )}
              >
                {o.icon}
                {o.label}
              </button>
            ))}
          </div>

          {lh ? (
            <div className="flex flex-col gap-3">
              <span className="text-[15px] font-semibold text-ink">{d.inUniversity ? "Your university" : "Your referee’s school or organisation"}</span>
              <div className="flex items-center gap-3 rounded-md bg-surface p-3.5 shadow-1" data-testid="letterhead-picked">
                <Crest crest={lh.crest} fallback={lh.shortName} primary={lh.colors.primary} accent={lh.colors.accent} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-semibold text-ink">{lh.institution}</span>
                  <span className="flex items-center gap-1.5 text-[13px] text-accent-soft-ink">
                    <BadgeCheck aria-hidden className="size-3.5" strokeWidth={2} /> Official letterhead
                    {lh.sample && <SampleTag className="ml-1" />}
                  </span>
                </span>
                <Button variant="ghost" size="sm" onClick={() => set({ letterheadId: undefined, letterhead: undefined, university: "", universityAddress: "" })}>
                  Change
                </Button>
              </div>
            </div>
          ) : (
            <div className="relative">
              {countries.length > 1 && (
                <label className="mb-3 block text-[14px] font-medium text-ink-2">
                  Filter universities by country
                  <select aria-label="Filter universities by country" value={countryFilter} onChange={(e) => setCountryFilter(e.target.value)} className="mt-1 block min-h-11 w-full rounded-md border border-line bg-surface px-3 text-[15px] text-ink">
                    <option value="">All countries</option>
                    {countries.map((code) => <option key={code} value={code}>{countryName(code)}</option>)}
                  </select>
                </label>
              )}
              <TextField
                label={d.inUniversity ? "Your university" : "Your referee’s school or organisation (optional)"}
                value={d.university}
                onChange={(e) => (set({ university: e.target.value, letterheadId: undefined, letterhead: undefined }), setFocused(true), setOutOfFree(false))}
                onFocus={() => setFocused(true)}
                placeholder={d.inUniversity ? "Start typing, e.g. University of Lagos or UNILAG" : "e.g. your school or organisation"}
                autoComplete="off"
                role="combobox"
                aria-expanded={focused && (matches.length > 0 || registryMatches.length > 0)}
                aria-controls="lh-options"
                aria-autocomplete="list"
              />
              {focused && matches.length > 0 && (
                <ul id="lh-options" role="listbox" aria-label="Universities with official letterheads" className="mt-2 overflow-hidden rounded-md bg-surface shadow-2">
                  {matches.map((m, i) => (
                    <li key={m.id} role="option" aria-selected={false} className={cn(i > 0 && "border-t border-line")}>
                      <button type="button" disabled={claiming !== null} onClick={() => void pick(m)} className="flex min-h-14 w-full items-center gap-3 px-3.5 py-2 text-left transition-colors duration-150 hover:bg-surface-2">
                        <Crest crest={m.crest} fallback={m.shortName} primary={m.colors.primary} accent={m.colors.accent} size={32} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] font-medium text-ink">{m.institution}</span>
                          <span className="block text-[12px] text-ink-3">
                            {m.region ? `${m.region}, ` : ""}
                            {countryName(m.country)} · Official letterhead{m.sample ? " · Sample" : ""}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {focused && registryMatches.length > 0 && (
                <ul role="listbox" aria-label="Universities available for typed recommendation drafts" className="mt-2 overflow-hidden rounded-md border border-line bg-surface shadow-1">
                  {registryMatches.map((m) => (
                    <li key={m.id} role="option" aria-selected={false}>
                      <button type="button" onClick={() => { set({ university: m.institution, universityAddress: "", department: "", letterheadId: undefined, letterhead: undefined, blankLetterhead: false }); setFocused(false); }} className="w-full px-3.5 py-3 text-left hover:bg-surface-2">
                        <span className="block text-[15px] font-medium">{m.institution}</span>
                        <span className="block text-[12px] text-ink-3">{countryName(m.country)} · {m.verification === "registry-exact" ? "ROR identity match" : m.verification === "registry-candidate" ? "Registry name requires confirmation" : m.verification === "official-site-identified" ? "Institutional website identified" : "Institution identity awaiting review"} · Unofficial referee-review draft · Official stationery must come from university</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {outOfFree ? (
                <div className="mt-2 rounded-md bg-gold-soft px-3.5 py-3 text-[14px] leading-5 text-ink">
                  <p className="font-semibold">You’ve used this month’s 3 free official letterheads.</p>
                  <p className="mt-0.5 text-ink-2">This letter will use a typed heading. Plus puts every letter on your university’s official letterhead.</p>
                  <Button href="/app/plan" size="sm" className="mt-2.5">
                    Upgrade to Plus
                  </Button>
                </div>
              ) : (
                !isPlus &&
                freeLeft !== null && (
                  <p className="mt-2 text-[13px] leading-[18px] text-ink-3">
                    Free plan: {freeLeft} of 3 official letterheads left this month.{" "}
                    <Link href="/app/plan" className="font-semibold text-accent-soft-ink underline underline-offset-[3px]">
                      Plus
                    </Link>{" "}
                    has no monthly limit.
                  </p>
                )
              )}
              {notFound && (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-md bg-surface-2 px-3.5 py-2.5 text-[13px] leading-[18px] text-ink-2">
                  <span>We don’t have this letterhead yet. We’ll use a typed heading for now.</span>
                  <Button
                    variant="text"
                    size="sm"
                    icon={<Plus />}
                    onClick={() => {
                      requestLetterhead(d.university);
                      toast("Thanks. We’ll add its official letterhead.");
                    }}
                  >
                    Ask us to add it
                  </Button>
                </div>
              )}
            </div>
          )}

          <TextField
            label={d.inUniversity ? "Your referee’s department" : "Department or office (optional)"}
            value={d.department}
            onChange={(e) => set({ department: e.target.value })}
            placeholder="e.g. Department of Electrical Engineering"
          />
          {!lh && (
            <TextArea
              label="Its address (optional)"
              value={d.universityAddress}
              onChange={(e) => set({ universityAddress: e.target.value })}
              placeholder={"e.g. P.M.B. 1234\nTown, State"}
              hint="One line per row."
              className="min-h-24"
            />
          )}
        </section>

        <section className="flex flex-col gap-4" aria-labelledby="to-h">
          <h3 id="to-h" className="text-[17px] font-[650] text-ink">
            To
          </h3>
          <TextField
            label="School or scholarship you’re applying to"
            value={d.recipient}
            onChange={(e) => set({ recipient: e.target.value })}
            placeholder="e.g. Commonwealth Master’s Scholarships"
          />
          <TextArea
            label="Their address (optional)"
            value={d.recipientAddress}
            onChange={(e) => set({ recipientAddress: e.target.value })}
            placeholder={"e.g. The Selection Committee\nStreet, City"}
            hint="It’s usually on the official scholarship page."
            className="min-h-24"
          />
        </section>

        {!lh && (
          <div className="overflow-hidden rounded-lg bg-surface shadow-1">
            <Switch
              checked={d.blankLetterhead}
              onChange={(v) => set({ blankLetterhead: v })}
              label="Leave the top blank"
              description="For printing on letterhead paper you already have."
            />
          </div>
        )}

        <Button type="submit" block disabled={!canNext}>
          Continue
        </Button>
      </form>
    </div>
  );
}

/* ---------------- The letter, laid out as a formal document ---------------- */

const fmtLetterDate = (at: number) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** The letter on paper: official letterhead (or a typed heading), date, recipient block and subject line. */
export function LetterDocument({
  details,
  studentName,
  date,
  children,
  className,
}: {
  details?: LetterDetails;
  studentName: string;
  date: number;
  children: ReactNode;
  className?: string;
}) {
  const library = useLetterheads();
  const d = details;
  const lh = resolveLetterhead(d, library);
  const addr = d ? splitLines(d.universityAddress) : [];
  const toAddr = d ? splitLines(d.recipientAddress) : [];
  const hasHead = d && !d.blankLetterhead && (d.university || d.department || addr.length > 0);

  return (
    <article className={cn("pv-paper font-serif text-ink", className)}>
      {!lh && (
        <p data-testid="unofficial-draft-notice" className="mb-5 border-b border-dashed border-ink/40 pb-2 text-center font-sans text-[11px] font-semibold uppercase tracking-wide text-ink-2">
          Unofficial draft for referee review — not issued or endorsed by a university
        </p>
      )}
      {lh ? (
        <OfficialLetterhead lh={lh} department={d?.department} />
      ) : d?.blankLetterhead ? (
        <div className="pv-letterhead-space mb-8 grid h-24 place-items-center rounded-md border border-dashed border-line-strong text-center font-sans text-[13px] leading-5 text-ink-3 print:border-0 print:text-transparent">
          <span className="flex items-center gap-2">
            <Stamp aria-hidden className="size-4" strokeWidth={1.8} />
            Space for letterhead paper
          </span>
        </div>
      ) : hasHead ? (
        <header data-testid="independent-school-context" className="mb-8 border-b border-ink/30 pb-4 text-center">
          <p className="mb-2 font-sans text-[10px] font-semibold uppercase tracking-wide text-ink-3">Institution named for student context only — not issuing university stationery</p>
          {d.university && <p className="font-sans text-[17px] font-semibold leading-6">{d.university}</p>}
          {d.department && <p className="mt-1 font-sans text-[13px] leading-5">{d.department}</p>}
          {addr.length > 0 && <p className="mt-1 font-sans text-[12px] leading-[18px] text-ink-2">{addr.join(" · ")}</p>}
        </header>
      ) : null}

      <p className="text-right text-[15px] leading-6">{fmtLetterDate(date)}</p>

      {d?.recipient && (
        <address className="mt-6 text-[15px] not-italic leading-6">
          <span className="block">The Selection Committee</span>
          <span className="block">{d.recipient}</span>
          {toAddr.map((l) => (
            <span key={l} className="block">
              {l}
            </span>
          ))}
        </address>
      )}

      <p className="mt-6 text-[15px] font-semibold leading-6">
        Re: Letter of recommendation for {studentName}
        {d?.recipient ? ` · ${d.recipient}` : ""}
      </p>

      <div className="mt-5">{children}</div>
    </article>
  );
}

export function LetterheadCue({ details }: { details?: LetterDetails }) {
  const library = useLetterheads();
  const isPlus = useStore(selTierLd) === "plus";
  const lh = resolveLetterhead(details, library);
  if (!isPlus && !lh)
    return (
      <Cue tone="neutral" icon={<Stamp aria-hidden />}>
        This is an unofficial typed draft. Your referee must review the content and use authorized institutional stationery when applicable.
      </Cue>
    );
  return (
    <Cue tone={lh ? "accent" : "neutral"} icon={lh ? <BadgeCheck aria-hidden /> : <Stamp aria-hidden />}>
      {lh
        ? `Set on the official ${lh.institution} letterhead. Export the PDF and give it to your referee to sign.`
        : "The university has no authorized stationery template here. Your document is an unofficial draft for referee review."}
    </Cue>
  );
}
