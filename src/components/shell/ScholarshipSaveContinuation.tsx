"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { scholarshipAppPath } from "@/lib/scholarship-save-intent";
import { clearScholarshipIntent, getPendingScholarshipSlug, subscribeSaveIntent } from "../article/scholarshipSaveClient";

const noPending = () => null;

export function ScholarshipSaveContinuation({ path }: { path: string }) {
  const slug = useSyncExternalStore(subscribeSaveIntent, getPendingScholarshipSlug, noPending);
  if (!slug || path === scholarshipAppPath(slug)) return null;

  return (
    <aside aria-label="Scholarship you were viewing" className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-line bg-accent-soft p-4">
      <p className="min-w-0 flex-1 text-[14px] leading-5 text-accent-soft-ink">Ready to save the scholarship you were viewing?</p>
      <Link href={scholarshipAppPath(slug)} className="inline-flex min-h-11 items-center rounded-md px-2 text-[14px] font-semibold text-accent-soft-ink underline underline-offset-2">
        Return to scholarship
      </Link>
      <button type="button" onClick={() => clearScholarshipIntent()} className="min-h-11 rounded-md px-2 text-[13px] text-ink-2">
        Dismiss
      </button>
    </aside>
  );
}
