/** Original low-data learning map for the fictional, non-graded editorial preview. */
const steps = [
  { label: "Find the record", detail: "Name the log, group or person that actually observed the result.", short: "Evidence" },
  { label: "Pick the right unit", detail: "A device, a visit and a person are different things. Use the same unit in both parts of a rate.", short: "Unit" },
  { label: "Check the leap", detail: "Ask what else changed and what was never measured. A before-and-after comparison is not proof of cause.", short: "Limit" },
  { label: "Write a smaller claim", detail: "Keep the part you can defend, credit the team, and say what you would measure next.", short: "Revision" },
] as const;

export function ClaimAuditMap() {
  return (
    <figure id="claim-audit-map" aria-labelledby="claim-audit-map-title" className="max-w-full scroll-mt-24 rounded-2xl border border-line bg-surface-2 px-4 py-5 sm:px-5">
      <figcaption id="claim-audit-map-title" className="mb-4 space-y-1">
        <p className="text-[12px] font-bold uppercase tracking-wide text-accent-soft-ink">Worked practice map</p>
        <p className="text-[19px] font-bold leading-tight text-ink">From a big claim to a defensible one</p>
      </figcaption>
      <ol aria-label="Claim audit steps" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {steps.map(({ label, detail, short }, index) => (
          <li key={short} className="min-w-0 rounded-xl border border-line bg-surface p-3">
            <div className="mb-2 flex items-center gap-2">
              <span aria-hidden="true" className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent-soft font-bold text-accent-soft-ink">{index + 1}</span>
              <span className="text-[11px] font-bold uppercase tracking-wider text-ink-3">{short}</span>
            </div>
            <p className="font-bold leading-snug text-ink">{label}</p>
            <p className="mt-1 text-[14px] leading-snug text-ink-2">{detail}</p>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-[13px] leading-relaxed text-ink-3">Use these steps in order, then try the fictional clinic records below before checking the worked answer.</p>
    </figure>
  );
}
