import { permanentRedirect } from "next/navigation";

/** Competencies are listed on the skills index, grouped by competency. */
export default function CompetenciesIndexRedirect(): never {
  permanentRedirect("/skills");
}
