import { permanentRedirect } from "next/navigation";

/** The canonical competency URLs live under /skills (see src/lib/discovery/urls.ts); /competencies is an alias that redirects. */
export default function CompetenciesAliasIndex(): never {
  permanentRedirect("/skills");
}
