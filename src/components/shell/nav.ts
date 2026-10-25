import { BadgeCheck, Bell, Compass, FileCheck2, FileText, FolderLock, GraduationCap, Home, LayoutList, Newspaper, Route, ScanSearch, UserPlus, UserRound, Waypoints, Workflow, type LucideIcon } from "lucide-react";

/**
 * Information architecture for the signed-in app (M17). The decision and its reasons are in docs/TWIN.md ("Navigation").
 *
 * Five tabs, one per VERB of the journey Find, Understand, Qualify, Prepare, Learn, Prove, Apply, Advance:
 *   Home     Mission Control: where you are, the next step, deadlines, applications, what you hold (and the workspace links below it)
 *   Explore  Find: opportunities, a scholarship's page, Today's edition, checking a link
 *   Learn    Learn: courses, your progress, assessments, certificates
 *   Career   Understand, Qualify, Prove, Advance: your goal, Career launch, Proof, interview practice
 *   Me       you: profile, goals, settings, plan, privacy, tools, help
 * Applications, Letters, Vault and Passport are Home's workspace (they are what you "have" and "do" for applying), so they are one
 * click away on desktop (sidebar) and two taps away on a phone (Home, then the workspace links). Nothing is further than two taps.
 *
 * Matching is by path SEGMENT (`/app/learn` matches `/app/learn/x`, never `/app/learning`). One function decides the tab for a path, so the
 * tab bar, the sidebar and the tests cannot disagree.
 */
export type TabId = "home" | "explore" | "learn" | "career" | "me";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  match: (path: string) => boolean;
}

const at = (path: string, base: string) => path === base || path.startsWith(`${base}/`);
const anyOf = (path: string, bases: readonly string[]) => bases.some((b) => at(path, b));

const TAB_PATHS: Record<TabId, readonly string[]> = {
  home: ["/app/twin", "/app/routines", "/app/applications", "/app/letters", "/app/vault", "/app/passport"],
  explore: ["/app/explore", "/app/s", "/app/today", "/app/check"],
  learn: ["/app/learn"],
  career: ["/app/career", "/app/launch", "/app/proof"],
  me: ["/app/me", "/app/tools", "/app/notifications", "/app/plan", "/app/help", "/app/support", "/app/whats-new", "/app/invite"],
};

/** The tab a path belongs to, or null for a path that is not part of the signed-in app. */
export function tabOf(path: string): TabId | null {
  if (path === "/app") return "home";
  for (const id of Object.keys(TAB_PATHS) as TabId[]) if (anyOf(path, TAB_PATHS[id])) return id;
  return null;
}

const tab = (id: TabId, href: string, label: string, icon: LucideIcon): NavItem => ({ href, label, icon, match: (p) => tabOf(p) === id });

/** The mobile tab bar (five slots) and the top of the desktop sidebar. */
export const APP_NAV: NavItem[] = [tab("home", "/app", "Home", Home), tab("explore", "/app/explore", "Explore", Compass), tab("learn", "/app/learn", "Learn", GraduationCap), tab("career", "/app/career", "Career", Route), tab("me", "/app/me", "Me", UserRound)];

/**
 * Home's workspace: the places you go to do and hold things. The second group of the desktop sidebar (so each is one click). Each item's
 * `match` is its OWN routes only, so on desktop the sidebar highlights the most specific item; on a phone they all sit under the Home tab.
 */
export const WORKSPACE_NAV: NavItem[] = [
  { href: "/app/applications", label: "Applications", icon: LayoutList, match: (p) => at(p, "/app/applications") || at(p, "/app/letters") },
  { href: "/app/vault", label: "Vault", icon: FolderLock, match: (p) => at(p, "/app/vault") },
  { href: "/app/passport", label: "Passport", icon: BadgeCheck, match: (p) => at(p, "/app/passport") },
  { href: "/app/today", label: "Today", icon: Newspaper, match: (p) => at(p, "/app/today") },
  { href: "/app/twin", label: "Career Twin", icon: Waypoints, match: (p) => at(p, "/app/twin") },
];

export interface HomeLink {
  href: string;
  label: string;
  hint: string;
  icon: LucideIcon;
}

/**
 * The "Your workspace" links on Home: every product surface that is not a tab, so each is two taps from anywhere (Home, then the link).
 * The reminders bell in Home's header covers /app/notifications. tests/twin-nav.spec.ts checks each of these is on the page.
 */
export const HOME_LINKS: HomeLink[] = [
  { href: "/app/applications", label: "Applications", hint: "Your checklists and drafts", icon: LayoutList },
  { href: "/app/letters", label: "Letters", hint: "Recommendation letter drafts", icon: FileText },
  { href: "/app/vault", label: "Vault", hint: "Documents, kept private", icon: FolderLock },
  { href: "/app/passport", label: "Passport", hint: "What you can share, and proof of skill", icon: BadgeCheck },
  { href: "/app/launch", label: "Career launch", hint: "Roles you qualify for, and what to do next", icon: Route },
  { href: "/app/proof", label: "Proof", hint: "Assessments, projects and simulations", icon: FileCheck2 },
  { href: "/app/launch/interviews", label: "Interview practice", hint: "Coverage of what a strong answer includes", icon: ScanSearch },
  { href: "/app/today", label: "Today", hint: "What changed and what closes soon", icon: Newspaper },
  { href: "/app/twin", label: "Career Twin", hint: "The full picture, with sources", icon: Waypoints },
  { href: "/app/routines", label: "Routines", hint: "Reminders you set", icon: Workflow },
  { href: "/app/invite", label: "Invite friends", hint: "Your link and how many joined", icon: UserPlus },
];

/** Reminders: the bell in the app's header. Listed so the manifest can prove it is reachable. */
export const HOME_BELL = { href: "/app/notifications", label: "Reminders", icon: Bell } as const;

/** The desktop sidebar item that should look active for a path: the most specific workspace item, else the tab. */
export function sidebarActive(path: string): string | null {
  const w = WORKSPACE_NAV.find((i) => i.match(path));
  if (w) return w.href;
  return APP_NAV.find((i) => i.match(path))?.href ?? null;
}

/* ---------------------------------------------------------------- manifest (tests/unit/twin-nav.spec.ts, tests/twin-nav.spec.ts) */

export interface AppRoute {
  href: string;
  label: string;
  tab: TabId;
  /** How a learner gets there: a tab, a link on Home (or the header bell), or a link on the Me page. */
  via: "tab" | "home" | "me";
  /** Taps from any signed-in page. A tab is 1; a link on Home or Me is 2 (the tab, then the link). */
  taps: 1 | 2;
}

const T = (href: string, label: string, t: TabId): AppRoute => ({ href, label, tab: t, via: "tab", taps: 1 });
const H = (href: string, label: string, t: TabId): AppRoute => ({ href, label, tab: t, via: "home", taps: 2 });
const M = (href: string, label: string): AppRoute => ({ href, label, tab: "me", via: "me", taps: 2 });

/** Every top-level signed-in surface and how it is reached. The unit test proves each is within two taps and has a consistent active tab. */
export const APP_ROUTES: AppRoute[] = [
  T("/app", "Home", "home"),
  T("/app/explore", "Explore", "explore"),
  T("/app/learn", "Learn", "learn"),
  T("/app/career", "Career", "career"),
  T("/app/me", "Me", "me"),
  H("/app/applications", "Applications", "home"),
  H("/app/letters", "Letters", "home"),
  H("/app/vault", "Vault", "home"),
  H("/app/passport", "Passport", "home"),
  H("/app/launch", "Career launch", "career"),
  H("/app/launch/interviews", "Interview practice", "career"),
  H("/app/proof", "Proof", "career"),
  H("/app/today", "Today", "explore"),
  H("/app/twin", "Career Twin", "home"),
  H("/app/routines", "Routines", "home"),
  H("/app/invite", "Invite friends", "me"),
  H("/app/notifications", "Reminders", "me"),
  M("/app/me/goals", "Goals"),
  M("/app/me/privacy", "Privacy"),
  M("/app/me/security", "Security"),
  M("/app/me/notifications", "Email settings"),
  M("/app/plan", "Plan"),
  M("/app/tools/cv", "CV builder"),
  M("/app/tools/cgpa", "CGPA converter"),
  M("/app/tools/interview", "Scholarship interview coach"),
  M("/app/help", "Help"),
  M("/app/whats-new", "What's new"),
];
