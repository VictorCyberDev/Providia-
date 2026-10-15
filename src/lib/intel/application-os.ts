export type ApplicationOsStage = "prepare" | "review" | "submit" | "complete";
export type ApplicationOsRequirementKind = "vault" | "statement" | "letter" | "other";

export interface ApplicationOsRequirement {
  key: string;
  label: string;
  done: boolean;
  kind: ApplicationOsRequirementKind;
  verify: boolean;
  verified: boolean;
}

export interface ApplicationOsInput {
  status: "saved" | "in-progress" | "submitted" | "decision";
  requirements: ApplicationOsRequirement[];
  requirementsKnown: boolean;
  portalReviewed: boolean;
  finalReviewed: boolean;
  daysLeft: number | null;
}

export interface ApplicationOsNextAction {
  kind: "requirement" | "requirements-check" | "portal-review" | "final-review" | "submit" | "track" | "deadline-check";
  label: string;
  detail: string;
  requirementKey?: string;
  requirementKind?: ApplicationOsRequirementKind;
}

export interface ApplicationOsPlan {
  stage: ApplicationOsStage;
  completedGates: number;
  totalGates: number;
  requirementsDone: number;
  requirementsTotal: number;
  blockers: ApplicationOsRequirement[];
  next: ApplicationOsNextAction;
}

const priorityOf = (r: ApplicationOsRequirement) => {
  if (r.verify && !r.verified) return 0;
  if (r.kind === "letter") return 1;
  if (r.kind === "statement") return 2;
  if (r.kind === "vault") return 3;
  return 4;
};

export function buildApplicationOsPlan(input: ApplicationOsInput): ApplicationOsPlan {
  const requirementsDone = input.requirements.filter((r) => r.done).length;
  const blockers = input.requirements.filter((r) => !r.done).sort((a, b) => priorityOf(a) - priorityOf(b) || a.label.localeCompare(b.label));
  const requirementsReady = input.requirementsKnown && blockers.length === 0;
  const submitted = input.status === "submitted" || input.status === "decision";
  const totalGates = 3;
  const completedGates = Number(requirementsReady) + Number(input.portalReviewed) + Number(input.finalReviewed);

  if (submitted) {
    return {
      stage: "complete",
      completedGates,
      totalGates,
      requirementsDone,
      requirementsTotal: input.requirements.length,
      blockers,
      next: {
        kind: "track",
        label: input.status === "decision" ? "Review the decision" : "Track your submitted application",
        detail: "Submission is already confirmed in Providia. Keep the official confirmation and watch for provider updates.",
      },
    };
  }

  if (input.daysLeft !== null && input.daysLeft < 0) {
    return {
      stage: "review",
      completedGates,
      totalGates,
      requirementsDone,
      requirementsTotal: input.requirements.length,
      blockers,
      next: {
        kind: "deadline-check",
        label: "Check the official page",
        detail: "The stored deadline has passed. Providia will not encourage submission until you confirm the provider is still accepting applications.",
      },
    };
  }

  if (!input.requirementsKnown) {
    return {
      stage: "review",
      completedGates,
      totalGates,
      requirementsDone,
      requirementsTotal: input.requirements.length,
      blockers,
      next: {
        kind: "requirements-check",
        label: "Confirm the live requirements",
        detail: "Providia does not have a complete requirement set for this opportunity. Check the official provider page before preparing or submitting anything.",
      },
    };
  }

  if (blockers.length) {
    const first = blockers[0]!;
    const verifyFirst = first.verify && !first.verified;
    return {
      stage: "prepare",
      completedGates,
      totalGates,
      requirementsDone,
      requirementsTotal: input.requirements.length,
      blockers,
      next: {
        kind: "requirement",
        label: verifyFirst ? `Verify ${first.label}` : `Finish ${first.label}`,
        detail: verifyFirst
          ? "Confirm this requirement against the official provider page before relying on it."
          : first.kind === "letter"
            ? "Start the recommendation first because another person may need time to respond."
            : first.kind === "statement"
              ? "Use the existing statement flow to draft, review and save the application-specific response."
              : first.kind === "vault"
                ? "Attach the required evidence from your Vault or add it if it is missing."
                : "Complete this requirement in the existing application checklist.",
        requirementKey: first.key,
        requirementKind: first.kind,
      },
    };
  }

  if (!input.portalReviewed) {
    return {
      stage: "review",
      completedGates,
      totalGates,
      requirementsDone,
      requirementsTotal: input.requirements.length,
      blockers,
      next: {
        kind: "portal-review",
        label: "Review the official portal",
        detail: "Compare Providia’s checklist with the provider’s live instructions, fields and deadline before final submission review.",
      },
    };
  }

  if (!input.finalReviewed) {
    return {
      stage: "review",
      completedGates,
      totalGates,
      requirementsDone,
      requirementsTotal: input.requirements.length,
      blockers,
      next: {
        kind: "final-review",
        label: "Run the final submission check",
        detail: "Confirm names, dates, attachments and written answers match the official portal before you submit.",
      },
    };
  }

  return {
    stage: "submit",
    completedGates,
    totalGates,
    requirementsDone,
    requirementsTotal: input.requirements.length,
    blockers,
    next: {
      kind: "submit",
      label: "Submit on the official portal",
      detail: "Your internal execution gates are complete. Submission remains under your control on the provider’s official portal.",
    },
  };
}
