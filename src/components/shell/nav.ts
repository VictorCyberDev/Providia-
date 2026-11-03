import { BadgeCheck, ClipboardList, Bell, Compass, FileCheck2, FileText, FolderLock, GraduationCap, Home, LayoutList, Newspaper, Route, ScanSearch, UserPlus, UserRound, Waypoints, Workflow, type LucideIcon } from "lucide-react";

/**
 * Signed-in information architecture.
 *
 * The customer-facing product intentionally exposes only five permanent concepts:
 * Home, Opportunities, Learn, Career and Me. Advanced capabilities remain reachable
 * contextually from those journeys; they do not compete for attention in primary navigation.
 */
export type TabId = "home" | "explore" | "learn" | "career" | "me" | "applications";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  match: (path: string) => boolean;
}

const at = (path: string, base: string) => path === base || path.startsWith(`${base}/`);
const anyOf = (path: string, bases: readonly string[]) => bases.some((b) => at(path, b));

const TAB_PATHS: Record<Exclude<TabId, "applications">, readonly string[]> = {
  home: ["/app/twin", "/app/routines", "/app/applications", "/app/letters", "/app/vault", "/app/passport"],
  explore: ["/app/explore", "/app/s", "/app/today", "/app/check"],
  learn: ["/app/learn"],
  career: ["/app/career", "/app/launch", "/app/proof"],
  me: ["/app/me", "/app/tools", "/app/notifications", "/app/plan", "/app/help", "/app/support", "/app/whats-new", "/app/invite"],
};

export function tabOf(path: string): TabId | null {
  if (path === "/app") return "home";
  for (const id of Object.keys(TAB_PATHS) as Array<keyof typeof TAB_PATHS>) if (anyOf(path, TAB_PATHS[id])) return id;
  return null;
}

const tab = (id: TabId, href: string, label: string, icon: LucideIcon): NavItem => ({ href, label, icon, match: (p) => tabOf(p) === id });

export const APP_NAV: NavItem[] = [
  tab("home", "/app", "Home", Home),
  tab("explore", "/app/explore", "Scholarships", Compass),
  tab("learn", "/app/learn", "Learn", GraduationCap),
  tab("career", "/app/career", "Career", Route),
  tab("me", "/app/me", "Profile", UserRound),
];

/**
 * Simplified signed-in navigation (feature flag SMART_HOME_V1): Home, Scholarships, Applications, Profile.
 * Learn and Career are not removed; they appear in context (a lesson for an essay requirement, a career plan once a goal
 * exists) and stay reachable by their own routes and from Profile. Everything else keeps its owner tab.
 */
const SIMPLE_PATHS: Record<"home" | "explore" | "applications" | "me", readonly string[]> = {
  home: ["/app/twin", "/app/routines", "/app/passport", "/app/learn", "/app/career", "/app/launch", "/app/proof"],
  explore: ["/app/explore", "/app/s", "/app/today", "/app/check"],
  applications: ["/app/applications", "/app/letters", "/app/vault"],
  me: ["/app/me", "/app/tools", "/app/notifications", "/app/plan", "/app/help", "/app/support", "/app/whats-new", "/app/invite"],
};
const simple = (id: keyof typeof SIMPLE_PATHS, href: string, label: string, icon: LucideIcon): NavItem => ({ href, label, icon, match: (p) => (id === "home" ? p === "/app" : false) || anyOf(p, SIMPLE_PATHS[id]) });
export const SIMPLE_NAV: NavItem[] = [
  simple("home", "/app", "Home", Home),
  simple("explore", "/app/explore", "Scholarships", Compass),
  simple("applications", "/app/applications", "Applications", ClipboardList),
  simple("me", "/app/me", "Profile", UserRound),
];

/** The navigation for this account (flag-driven so the change rolls out in stages). */
export const navFor = (simplified: boolean): NavItem[] => (simplified ? SIMPLE_NAV : APP_NAV);

/**
 * Legacy/contextual destinations. Retained as route metadata for compatibility and tests,
 * but no longer rendered as a permanent second sidebar.
 */
export const WORKSPACE_NAV: NavItem[] = [
  { href: "/app/applications", label: "Applications", icon: LayoutList, match: (p) => at(p, "/app/applications") || at(p, "/app/letters") },
  { href: "/app/vault", label: "Documents", icon: FolderLock, match: (p) => at(p, "/app/vault") },
  { href: "/app/passport", label: "Share progress", icon: BadgeCheck, match: (p) => at(p, "/app/passport") },
  { href: "/app/today", label: "Updates", icon: Newspaper, match: (p) => at(p, "/app/today") },
  { href: "/app/twin", label: "My plan", icon: Waypoints, match: (p) => at(p, "/app/twin") },
];

export interface HomeLink {
  href: string;
  label: string;
  hint: string;
  icon: LucideIcon;
}

/** Contextual destinations available to journeys that need them; Home no longer dumps the full catalogue. */
export const HOME_LINKS: HomeLink[] = [
  { href: "/app/applications", label: "Applications", hint: "Your checklists and drafts", icon: LayoutList },
  { href: "/app/letters", label: "Recommendation letters", hint: "Prepare letters when an application needs them", icon: FileText },
  { href: "/app/vault", label: "Documents", hint: "Your private application documents", icon: FolderLock },
  { href: "/app/passport", label: "Share progress", hint: "Create a privacy-safe shareable snapshot", icon: BadgeCheck },
  { href: "/app/launch", label: "Career plan", hint: "Roles you qualify for and what to do next", icon: Route },
  { href: "/app/proof", label: "Skills & certificates", hint: "Assessments, projects and simulations", icon: FileCheck2 },
  { href: "/app/launch/interviews", label: "Interview practice", hint: "Practice when an interview is approaching", icon: ScanSearch },
  { href: "/app/today", label: "Updates", hint: "What changed and what closes soon", icon: Newspaper },
  { href: "/app/twin", label: "My plan", hint: "Your complete opportunity, learning and career picture", icon: Waypoints },
  { href: "/app/routines", label: "Reminders", hint: "Things you asked Providia to remind you about", icon: Workflow },
  { href: "/app/invite", label: "Invite friends", hint: "Your referral link and progress", icon: UserPlus },
];

export const HOME_BELL = { href: "/app/notifications", label: "Reminders", icon: Bell } as const;

/** Primary active item. Contextual pages remain associated with their parent journey. */
export function sidebarActive(path: string, items: NavItem[] = APP_NAV): string | null {
  return items.find((i) => i.match(path))?.href ?? null;
}

export interface AppRoute {
  href: string;
  label: string;
  tab: TabId;
  via: "tab" | "home" | "me";
  taps: 1 | 2;
}

const T = (href: string, label: string, t: TabId): AppRoute => ({ href, label, tab: t, via: "tab", taps: 1 });
const H = (href: string, label: string, t: TabId): AppRoute => ({ href, label, tab: t, via: "home", taps: 2 });
const M = (href: string, label: string): AppRoute => ({ href, label, tab: "me", via: "me", taps: 2 });

export const APP_ROUTES: AppRoute[] = [
  T("/app", "Home", "home"),
  T("/app/explore", "Scholarships", "explore"),
  T("/app/learn", "Learn", "learn"),
  T("/app/career", "Career", "career"),
  T("/app/me", "Profile", "me"),
  H("/app/applications", "Applications", "home"),
  H("/app/letters", "Recommendation letters", "home"),
  H("/app/vault", "Documents", "home"),
  H("/app/passport", "Share progress", "home"),
  H("/app/launch", "Career plan", "career"),
  H("/app/launch/interviews", "Interview practice", "career"),
  H("/app/proof", "Skills & certificates", "career"),
  H("/app/today", "Updates", "explore"),
  H("/app/twin", "My plan", "home"),
  H("/app/routines", "Reminders", "home"),
  H("/app/invite", "Invite friends", "me"),
  H("/app/notifications", "Reminders", "me"),
  M("/app/me/goals", "Goals"),
  M("/app/me/privacy", "Privacy"),
  M("/app/me/security", "Security"),
  M("/app/me/notifications", "Email settings"),
  M("/app/plan", "Plan"),
  M("/app/tools/cv", "CV builder"),
  M("/app/tools/cgpa", "Add your result"),
  M("/app/tools/interview", "Scholarship interview coach"),
  M("/app/help", "Help"),
  M("/app/whats-new", "What's new"),
];
