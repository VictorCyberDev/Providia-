import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SectionPanel, SectionSkeleton } from "../../src/components/admin/control-room/SectionPanel";
import { SectionsNotice } from "../../src/components/admin/control-room/ControlRoomSections";
import { unavailableSection, type SectionView } from "../../src/lib/control-room/model";
import { buildBilling } from "../../src/lib/control-room/sections/billing";
import { buildDiscovery } from "../../src/lib/control-room/sections/discovery";
import { buildOpportunity, OPPORTUNITY_DEF } from "../../src/lib/control-room/sections/opportunity";
import * as fx from "./controlroom-fixtures";

/**
 * Server-renders the Control Room components from real view models and prints the markup as JSON. Run by controlroom-render.spec.ts through
 * tsx because Playwright's own transform treats JSX imports specially (same approach as career-app-render.script.ts).
 */
const html = (view: SectionView) => renderToStaticMarkup(h(SectionPanel, { view }));

const escaping = fx.opportunityRaw();
escaping.metrics.failed_sources = fx.ok({ sources_unavailable: 1, health_states: {}, worst: [{ cycle_id: "cycle:<script>alert(1)</script>", host: "x.test", health_state: "unavailable", consecutive_failures: 1, last_failure_at: null, last_http_status: null }] });

const out = {
  opportunity: html(buildOpportunity(fx.opportunityRaw())),
  billing: html(buildBilling(fx.billingRaw())),
  discovery: html(buildDiscovery(fx.discoveryRaw(), null, fx.sitemaps, fx.AS_OF)),
  unavailable: html(unavailableSection(OPPORTUNITY_DEF, "canceling statement due to statement timeout")),
  skeleton: renderToStaticMarkup(h(SectionSkeleton, { id: "career", title: "Career" })),
  noticeOffline: renderToStaticMarkup(h(SectionsNotice, { kind: "offline" })),
  noticeForbidden: renderToStaticMarkup(h(SectionsNotice, { kind: "forbidden" })),
  escaping: html(buildOpportunity(escaping)),
};
process.stdout.write(JSON.stringify(out));
