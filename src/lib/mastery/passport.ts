import type { TaskKind } from "@/domain/mastery/tasks";
import { STATE_LABEL } from "@/domain/mastery/states";

/**
 * Passport read model for accepted artifacts. It is derived from the immutable submission and decision rows
 * (view mastery_accepted_artifacts); nothing is copied into a second document store. Items mirror the shape of the
 * Application Passport's PassportEvidenceItem so the Passport view can list them next to profile facts and vault documents.
 */
export interface AcceptedArtifactRow {
  submissionId: string;
  taskKind: TaskKind;
  taskId: string;
  title: string;
  authority: "rubric" | "reviewer";
  score: number | null;
  acceptedAt: string;
  links: string[];
  hasFile: boolean;
}

export interface ProofPassportItem {
  key: string;
  label: string;
  value: string;
  status: "known";
  source: "mastery";
  href: string;
  note: string;
}

export function proofPassportItems(rows: AcceptedArtifactRow[]): ProofPassportItem[] {
  return [...rows]
    .sort((a, b) => b.acceptedAt.localeCompare(a.acceptedAt))
    .map((r) => {
      const state = STATE_LABEL[r.taskKind === "project" || r.taskKind === "course_project" ? "project-demonstrated" : "simulation-demonstrated"];
      return {
        key: `mastery:${r.submissionId}`,
        label: r.title,
        value: `${state}${r.score !== null ? ` · ${Math.round(r.score * 100)}%` : ""}`,
        status: "known" as const,
        source: "mastery" as const,
        href: `/app/proof/submissions/${r.submissionId}`,
        note: `Accepted ${r.acceptedAt.slice(0, 10)} by ${r.authority === "reviewer" ? "a human reviewer" : "rubric checks"}. Providia's rubric, not an external credential.${r.links.length || r.hasFile ? " Includes the artifact you submitted." : ""}`,
      };
    });
}
