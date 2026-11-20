import { liveSwitch, type EntityType, type LiveSwitch } from "@/lib/discovery/flags";

/**
 * Links of the public site (header, menu and footer). A link to a page TYPE appears only when that type is live in the discovery switch
 * (src/lib/discovery/flags.ts, env DISCOVERY_ENTITIES), the same switch the sitemaps and feeds use, so the navigation never points at a
 * page the owner has not turned on. Pages that always exist (Scholarships, Today, Newsroom, Pricing, Partners) carry no condition.
 */
export interface PublicLink {
  label: string;
  href: string;
  /** The discovery entity type whose pages this link opens; the link is hidden while that type is not live. */
  needs?: EntityType;
}

/** Header: few, in the order of the journey. Everything else is in the menu and the footer. */
const HEADER: PublicLink[] = [
  { label: "Scholarships", href: "/scholarships" },
  { label: "Opportunities", href: "/opportunities", needs: "programme" },
  { label: "Learn", href: "/learn", needs: "course" },
  { label: "Careers", href: "/careers", needs: "career" },
  { label: "Today", href: "/today" },
  { label: "Pricing", href: "/pricing" },
];

/** The menu (phones) adds what the header leaves out. */
const MENU_EXTRA: PublicLink[] = [
  { label: "Newsroom", href: "/newsroom" },
  { label: "Countries", href: "/scholarships#countries" },
  { label: "Recommendation letters", href: "/recommendation-letters" },
  { label: "How it works", href: "/#how-it-works" },
  { label: "Safety", href: "/#safety" },
  { label: "Partners", href: "/partners" },
  { label: "Get the app", href: "/install" },
];

const FOOTER_PRODUCT: PublicLink[] = [
  { label: "Scholarships", href: "/scholarships" },
  { label: "Opportunities", href: "/opportunities", needs: "programme" },
  { label: "Learn", href: "/learn", needs: "course" },
  { label: "Careers", href: "/careers", needs: "career" },
  { label: "Today", href: "/today" },
  { label: "Newsroom", href: "/newsroom" },
  { label: "Check a scholarship", href: "/check" },
  { label: "Get the app", href: "/install" },
  { label: "Pricing", href: "/pricing" },
  { label: "What’s new", href: "/changelog" },
];

const keep = (links: PublicLink[], isLive: LiveSwitch): PublicLink[] => links.filter((l) => !l.needs || isLive({ type: l.needs }));

export function publicNav(isLive: LiveSwitch = liveSwitch()) {
  const header = keep(HEADER, isLive);
  return { header, menu: [...header, ...keep(MENU_EXTRA, isLive)], footerProduct: keep(FOOTER_PRODUCT, isLive) };
}
