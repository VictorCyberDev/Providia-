import type { ReactNode } from "react";
import { Notice, SignInPrompt } from "./ui";

/** What a visitor sees where a personal view needs an account or the backend is unavailable. Never a blank page, never invented data. */
export function Gate({ kind, next, children }: { kind: "off" | "signed-out" | "error" | null; next: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-8">
      {kind === "off" && (
        <Notice title="Your personal career picture is not available here" tone="warning">
          <p>This build has no connected account service, so goals, evidence and readiness are switched off. You can still read every role and what it asks for.</p>
        </Notice>
      )}
      {kind === "signed-out" && <SignInPrompt next={next}>Sign in to set a career goal and see how your learning, assessments and accepted work measure up. Reading the roles below is open to everyone.</SignInPrompt>}
      {kind === "error" && (
        <Notice title="Your career picture is temporarily unavailable" tone="warning">
          <p>Your goals and evidence are safe. Try again in a moment.</p>
        </Notice>
      )}
      {children}
    </div>
  );
}
