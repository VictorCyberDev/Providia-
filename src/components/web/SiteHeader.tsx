import { PublicHeader } from "@/components/shell/PublicHeader";
import { publicNav } from "@/components/shell/publicNav";

/**
 * Public site header. A server component so it can read the discovery live-switch (DISCOVERY_ENTITIES): links to Opportunities, Learn and
 * Careers appear only when those page types are live. The interactive header itself is src/components/shell/PublicHeader.tsx.
 */
export function SiteHeader() {
  const nav = publicNav();
  return <PublicHeader links={nav.header} menuLinks={nav.menu} />;
}
