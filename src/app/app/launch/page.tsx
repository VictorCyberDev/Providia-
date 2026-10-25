import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/PageHeader";
import { LaunchDashboard, type LaunchProps } from "@/components/launch/LaunchDashboard";
import { FRAMEWORKS } from "@/domain/career/registry";
import { mentionsInterview } from "@/lib/intel/next-action";
import { currentLearner, learnBackendReady } from "@/lib/learn/auth";
import { careerOpportunities, skillNames, slimOpportunity } from "@/lib/launch/catalogue";
import { loadLaunchData } from "@/lib/launch/data";

export const metadata: Metadata = { title: "Career launch" };
export const dynamic = "force-dynamic";

/**
 * Career launch: where preparation meets opportunity. Server side it reads the learner's own goal, evidence, learning progress and
 * stated facts; the open opportunities of career kinds come from the ordinary catalogue. The browser then compares them, keeping
 * eligibility, qualification, preferences and readiness apart, and plans the next step through the Application OS.
 * A failed read is shown as a failure, never as "no evidence".
 */
export default async function LaunchPage() {
  const today = new Date().toISOString().slice(0, 10);
  const careers = careerOpportunities();
  const interviewIn: Record<string, boolean> = {};
  for (const c of careers) {
    try {
      interviewIn[c.o.id] = mentionsInterview(c.o);
    } catch {
      interviewIn[c.o.id] = false;
    }
  }
  const opportunities = careers.map((c) => slimOpportunity(c.o));

  let mode: LaunchProps["mode"] = "offline";
  let data: LaunchProps["data"] = null;
  if (learnBackendReady()) {
    const learner = await currentLearner();
    if (!learner) mode = "signed-out";
    else {
      try {
        data = await loadLaunchData(learner.id);
        mode = "ready";
      } catch {
        mode = "error";
      }
    }
  }
  const names = skillNames(FRAMEWORKS.flatMap((f) => f.skills.map((s) => s.id)));

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        eyebrow="Career launch"
        title="From what you can do to what you can apply for"
        subtitle="See which internships, apprenticeships, graduate programmes, research placements, fellowships, grants and accelerators you are eligible for and qualified for, and what to do next. Providia never estimates your chance of being hired."
      />
      <LaunchDashboard mode={mode} today={today} opportunities={opportunities} interviewIn={interviewIn} skillNames={names} data={data} />
    </div>
  );
}
