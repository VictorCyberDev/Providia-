"use client";
import { useState, type CSSProperties } from "react";
import type { CrestSpec, Letterhead } from "@/data/letterheads";
import { cn } from "@/lib/cn";
import { LOCAL_CRESTS } from "@/data/crests-local";

/** The institution's crest: an uploaded image (sized by height so wide logos stay legible), or a drawn shield / seal / book mark with its monogram. */
export function Crest({ crest, primary, accent, size = 56, className, fallback }: { crest: CrestSpec; primary: string; accent: string; size?: number; className?: string; fallback?: string }) {
  const [broken, setBroken] = useState(false);
  if (crest.kind === "image" && !broken) {
    // Prefer our trimmed copy of the official logo (scripts/crests.mjs); fall back to the institution's own URL.
    const local = LOCAL_CRESTS[crest.src];
    // Wide wordmarks already carry the name, so they sit a little lower than square crests.
    const h = local && local.w / local.h > 2.2 ? Math.round(size * 0.72) : size;
    const img = (
      // eslint-disable-next-line @next/next/no-img-element -- official crest; not optimisable
      <img
        src={local?.src ?? crest.src}
        alt=""
        height={h}
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
        className={cn("shrink-0 object-contain", !local?.onDark && className)}
        // Logos are often wide (e.g. 300×121): size by height and let the width follow, up to a sensible cap.
        style={{ height: h, width: "auto", maxWidth: Math.round(size * 2.6) }}
      />
    );
    // Logos drawn for dark backgrounds (white artwork) go on the institution's colour so they stay visible on paper.
    return local?.onDark ? (
      <span className={cn("inline-flex shrink-0 rounded-[10px]", className)} style={{ background: primary, padding: Math.round(size * 0.1), printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }}>
        {img}
      </span>
    ) : (
      img
    );
  }
  const m = (crest.kind === "image" ? (fallback ?? "") : crest.monogram).slice(0, 4);
  const kind = crest.kind === "image" ? "shield" : crest.kind;
  const fs = m.length > 3 ? 13 : m.length > 2 ? 16 : 20;
  return (
    <svg aria-hidden viewBox="0 0 64 64" width={size} height={size} className={cn("shrink-0", className)}>
      {kind === "shield" && (
        <>
          <path d="M32 3 L57 11 V30 C57 45 46 55 32 61 C18 55 7 45 7 30 V11 Z" fill={primary} />
          <path d="M32 7.5 L53 14.2 V30 C53 42.6 44 51.2 32 56.5 C20 51.2 11 42.6 11 30 V14.2 Z" fill="none" stroke={accent} strokeWidth="1.6" />
          <path d="M20 20 H44" stroke={accent} strokeWidth="1.2" />
          <text x="32" y="38" textAnchor="middle" fontFamily="Georgia, 'Times New Roman', serif" fontWeight="700" fontSize={fs} fill="#fff" letterSpacing="0.5">
            {m}
          </text>
        </>
      )}
      {kind === "seal" && (
        <>
          <circle cx="32" cy="32" r="30" fill={primary} />
          <circle cx="32" cy="32" r="26" fill="none" stroke={accent} strokeWidth="1.6" />
          <circle cx="32" cy="32" r="21.5" fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="0.8" strokeDasharray="1.5 2.2" />
          <text x="32" y={32 + fs * 0.36} textAnchor="middle" fontFamily="Georgia, 'Times New Roman', serif" fontWeight="700" fontSize={fs} fill="#fff" letterSpacing="0.5">
            {m}
          </text>
        </>
      )}
      {kind === "book" && (
        <>
          <rect x="4" y="4" width="56" height="56" rx="10" fill={primary} />
          <path d="M14 20 C20 17 26 17 32 21 C38 17 44 17 50 20 V35 C44 32 38 32 32 36 C26 32 20 32 14 35 Z" fill="none" stroke={accent} strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M32 21 V36" stroke={accent} strokeWidth="1.4" />
          <text x="32" y="52" textAnchor="middle" fontFamily="Georgia, 'Times New Roman', serif" fontWeight="700" fontSize={Math.min(fs, 13)} fill="#fff" letterSpacing="1">
            {m}
          </text>
        </>
      )}
    </svg>
  );
}

const printExact: CSSProperties = { printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" };

function contactLine(lh: Letterhead) {
  return [lh.phone && `Tel: ${lh.phone}`, lh.email, lh.website].filter(Boolean) as string[];
}

/** The institution's official letterhead, set at the top of the letter. Always printed on white paper colours. */
export function OfficialLetterhead({ lh, department }: { lh: Letterhead; department?: string }) {
  const { primary, accent } = lh.colors;
  const contact = contactLine(lh);

  if (lh.layout === "band")
    return (
      <header className="mb-8" style={printExact} data-letterhead={lh.id}>
        <div className="-mx-[18px] flex items-center gap-4 px-[18px] py-4 sm:-mx-8 sm:px-8" style={{ background: primary }}>
          <Crest crest={lh.crest} fallback={lh.shortName} primary={primary} accent="#ffffff" size={76} className="rounded-[12px] ring-1 ring-white/40" />
          <div className="min-w-0">
            <p className="text-[18px] font-bold uppercase leading-6 tracking-[0.08em] text-white sm:text-[20px]">{lh.institution}</p>
            {lh.motto && <p className="mt-0.5 text-[12px] italic leading-4 text-white/80">{lh.motto}</p>}
          </div>
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b py-2.5 text-[12px] leading-[17px]" style={{ borderColor: accent, color: "#3d4541" }}>
          <span className="font-semibold" style={{ color: primary }}>
            {department}
          </span>
          <span>{[...lh.addressLines, ...contact].join(" · ")}</span>
        </div>
      </header>
    );

  if (lh.layout === "left")
    return (
      <header className="mb-8 border-b-2 pb-4" style={{ ...printExact, borderColor: primary }} data-letterhead={lh.id}>
        <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
          <Crest crest={lh.crest} fallback={lh.shortName} primary={primary} accent={accent} size={76} />
          <div className="min-w-[180px] flex-1 self-center">
            <p className="text-[18px] font-bold uppercase leading-[23px] tracking-[0.05em] sm:text-[20px]" style={{ color: primary }}>
              {lh.institution}
            </p>
            {lh.motto && (
              <p className="text-[12px] italic leading-4" style={{ color: accent }}>
                {lh.motto}
              </p>
            )}
            {department && <p className="mt-1.5 text-[14px] font-semibold leading-5">{department}</p>}
          </div>
          <div className="hidden shrink-0 text-right text-[11.5px] leading-[16px] text-[#3d4541] sm:block">
            {[...lh.addressLines, ...contact].map((x) => (
              <p key={x}>{x}</p>
            ))}
          </div>
        </div>
        <p className="mt-2 text-[11.5px] leading-4 text-[#3d4541] sm:hidden">{[...lh.addressLines, ...contact].join(" · ")}</p>
      </header>
    );

  return (
    <header className="mb-8 flex flex-col items-center text-center" style={printExact} data-letterhead={lh.id}>
      <Crest crest={lh.crest} fallback={lh.shortName} primary={primary} accent={accent} size={100} />
      <p className="mt-3 text-[19px] font-bold uppercase leading-6 tracking-[0.07em] sm:text-[21px]" style={{ color: primary }}>
        {lh.institution}
      </p>
      {lh.motto && (
        <p className="text-[12px] italic leading-4" style={{ color: accent }}>
          {lh.motto}
        </p>
      )}
      {department && <p className="mt-1.5 text-[14.5px] font-semibold leading-5">{department}</p>}
      <p className="mt-1 text-[11.5px] leading-4 text-[#3d4541]">{[...lh.addressLines, ...contact].join(" · ")}</p>
      <div className="mt-3 w-full" aria-hidden>
        <div className="h-[2px] w-full" style={{ background: primary }} />
        <div className="mt-[3px] h-px w-full" style={{ background: accent }} />
      </div>
    </header>
  );
}
