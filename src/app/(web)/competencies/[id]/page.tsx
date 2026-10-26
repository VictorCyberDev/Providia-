import { notFound, permanentRedirect } from "next/navigation";
import { liveEntity } from "@/components/web/graph/load";
import { canonicalPathFor } from "@/lib/discovery/urls";

/**
 * /competencies/<id> is an alias. The discovery contract makes /skills/competencies/<id> canonical, so this redirects
 * permanently when the competency is live and answers 404 otherwise (no second indexable copy of the page).
 */
export default async function CompetencyAlias({ params }: { params: Promise<{ id: string }> }): Promise<never> {
  const { id } = await params;
  if (!liveEntity("competency", id)) notFound();
  permanentRedirect(canonicalPathFor("competency", id));
}
