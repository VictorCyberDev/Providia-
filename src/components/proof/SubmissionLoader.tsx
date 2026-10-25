"use client";

import { useEffect, useState } from "react";
import { Skeleton, StateView } from "@/components/ui/States";
import { masteryCall, statusText, type SubmissionViewData } from "./api";
import { SubmissionResult } from "./SubmissionResult";

/** Where a learner goes to try a task again. Course task ids end in the course version (see course-tasks.ts), which the page does not need. */
function retryHrefFor(s: SubmissionViewData): string {
  if (s.taskKind === "course_project" || s.taskKind === "course_simulation") {
    const slug = s.taskId.replace(/-\d+-\d+-\d+$/, "");
    return `/app/proof/courses/${slug}/${s.taskKind === "course_simulation" ? "simulation" : "project"}`;
  }
  return `/app/proof/${s.taskKind === "simulation" ? "simulations" : "projects"}/${s.taskId}`;
}

/** Loads one of the learner's own submissions (the API returns 404 for anyone else's) and shows its stored evaluation. */
export function SubmissionLoader({ id }: { id: string }) {
  const [s, setS] = useState<SubmissionViewData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let off = false;
    void masteryCall<{ submission: SubmissionViewData }>(`/api/mastery/submissions/${id}`).then((r) => {
      if (off) return;
      if (r.ok && r.data) setS(r.data.submission);
      else setErr(r.status === 404 ? "This submission was not found." : statusText(r.status, r.data));
    });
    return () => {
      off = true;
    };
  }, [id]);
  if (err) return <StateView tone="warning" title="Cannot show this submission" body={err} />;
  if (!s) return <Skeleton className="h-64" />;
  return <SubmissionResult initial={s} retryHref={retryHrefFor(s)} />;
}
