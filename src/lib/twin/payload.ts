import type { Opportunity } from "@/data/types";
import type { CourseOffer, Diagnosis, EvidenceRecord } from "@/domain/career/types";
import type { InterviewState } from "@/domain/launch/interview-progress";
import type { NbaEnrollment } from "@/domain/launch/nba";
import type { LaunchFacts, LaunchPrefs } from "@/domain/launch/types";
import type { TodayTeaser, TwinCareerChange, TwinEventRow, TwinLearningItem } from "@/domain/twin";

/**
 * What the server hands the browser for the Career Twin. Everything here is ONE learner's own read model (from their authenticated session)
 * or public catalogue data; it is serialisable and carries no secrets. When the learner cannot be identified (no accounts, signed out, a
 * failed read) the payload says so and carries NO personal fields: unknown stays unknown.
 */
export type TwinNotReady = {
  account: "signed-out" | "offline" | "error";
  todayEdition: TodayTeaser | null;
};

export interface TwinReady {
  account: "ready";
  goal: { roleId: string; roleName: string } | null;
  diagnosis: Diagnosis | null;
  evidence: EvidenceRecord[];
  catalog: CourseOffer[];
  enrollments: NbaEnrollment[];
  interviews: InterviewState;
  profile: { facts: LaunchFacts; prefs: LaunchPrefs; stated: boolean };
  career: { change: TwinCareerChange | null; lastSnapshotAt: string | null };
  learning: TwinLearningItem[];
  courseTitles: Record<string, string>;
  rows: TwinEventRow[];
  skillNames: Record<string, string>;
  /** Public catalogue records of the career-launch kinds, slimmed (validated career blocks, no article or sources). */
  careerOpportunities: Opportunity[];
  interviewIn: Record<string, boolean>;
  todayEdition: TodayTeaser | null;
}

export type TwinServerPayload = TwinNotReady | TwinReady;
