import type { OpportunityType } from "@/data/types";

/** Goal options shown in Me › Goals (the opportunity types the intelligence layer can match against). */
export const GOAL_OPTS: Array<{ value: OpportunityType; label: string; hint: string }> = [
  { value: "scholarship", label: "Scholarships", hint: "Funding for a degree or course" },
  { value: "graduate_program", label: "Master’s and PhD places", hint: "Funded graduate programmes" },
  { value: "fellowship", label: "Fellowships", hint: "Leadership, research or professional" },
  { value: "research", label: "Research", hint: "Research roles and programmes" },
  { value: "internship", label: "Internships", hint: "Work experience" },
  { value: "competition", label: "Competitions and prizes", hint: "Essays, innovation, arts" },
  { value: "grant", label: "Grants", hint: "Project, travel or research funding" },
];
