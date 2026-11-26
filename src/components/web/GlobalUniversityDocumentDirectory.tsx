"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { track } from "@/lib/analytics";
import {
  GLOBAL_UNIVERSITY_DOCUMENT_SUPPORT,
  SUPPORTED_COUNTRIES,
  universityDraftToolPath,
} from "@/lib/global-university-document-support";

/**
 * An accessible, searchable directory with school-specific neutral preparation.
 * Never describe this as official stationery or expose a logo/crest for copying.
 */
export function GlobalUniversityDocumentDirectory() {
  const [country, setCountry] = useState("");
  const [query, setQuery] = useState("");
  const list = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return GLOBAL_UNIVERSITY_DOCUMENT_SUPPORT.filter(
      (u) => (!country || u.country === country) &&
        (!q || u.institution.toLocaleLowerCase().includes(q))
    );
  }, [country, query]);

  return (
    <section aria-label="350 university document preparation choices" className="mt-9">
      <div className="grid gap-4 rounded-2xl border border-line bg-surface p-5 sm:grid-cols-[minmax(0,1fr)_240px] sm:p-6">
        <label className="grid gap-2 text-sm font-semibold text-ink">
          Find your university
          <input
            type="search"
            aria-label="Search universities"
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="e.g. University of Ghana, Harvard, IIT Bombay"
            className="min-h-12 rounded-md border border-line bg-surface-2 px-4 text-base font-normal text-ink"
          />
        </label>
        <label className="grid gap-2 text-sm font-semibold text-ink">
          Country
          <select
            aria-label="Filter by country"
            value={country}
            onChange={(event) => setCountry(event.target.value)}
            className="min-h-12 rounded-md border border-line bg-surface-2 px-3 text-base font-normal text-ink"
          >
            <option value="">All 10 countries</option>
            {SUPPORTED_COUNTRIES.map(({code,name}) => (
              <option key={code} value={code}>{name} (35)</option>
            ))}
          </select>
        </label>
      </div>
      <p className="my-5 text-sm text-ink-3" role="status" aria-live="polite">
        Showing {list.length} of 350 universities · 350 neutral preparation drafts available · 0 official international letterheads authorized.
      </p>
      <ul className="grid gap-3 md:grid-cols-2" data-testid="global-document-universities">
        {list.map((entry) => {
          const countryName = SUPPORTED_COUNTRIES.find((x) => x.code === entry.country)?.name ?? entry.country;
          return (
            <li key={entry.country + entry.institution} className="rounded-xl border border-line bg-surface p-5">
              <h2 className="text-[17px] font-bold leading-6 text-ink">{entry.institution}</h2>
              <p className="mt-1 text-xs text-ink-3">{countryName} · {entry.verification === "registry-exact" ? "ROR identity match" : entry.verification === "registry-candidate" ? "Registry candidate — check official identity" : "Institution website identified"}</p>
              <div className="mt-4 rounded-md bg-surface-2 px-3 py-2 text-xs font-semibold leading-5 text-ink-2">
                Student preparation draft only · Not university-issued stationery
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Link
                  href={universityDraftToolPath(entry)}
                  onClick={() => track("global_university_document_draft_start", {country:entry.country, verification:entry.verification})}
                  className="inline-flex min-h-11 items-center rounded-full bg-accent px-4 py-2 text-sm font-semibold text-white"
                >
                  Prepare free draft
                </Link>
                <a
                  href={entry.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center text-sm font-semibold text-accent-soft-ink underline underline-offset-4"
                >
                  Institution website
                </a>
              </div>
              <p className="mt-3 text-xs leading-5 text-ink-3">
                Need an official letterhead? Ask your referee or the institution’s authorized office. Providia cannot issue it.
              </p>
            </li>
          );
        })}
      </ul>
      {list.length === 0 && (
        <p className="rounded-xl border border-line bg-surface p-6 text-center text-ink-2">
          No matches in this directory. Try another country or a shorter university name.
        </p>
      )}
    </section>
  );
}
