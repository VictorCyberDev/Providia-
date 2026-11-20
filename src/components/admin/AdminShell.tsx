"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore, type ReactNode } from "react";
import { Activity, BarChart3, Bell, Briefcase, FlaskConical, Gauge, Globe2, GraduationCap, Handshake, HeartHandshake, Inbox, Landmark, Megaphone, Repeat, Share2, ShieldCheck, Sparkles, Target, Timer, TrendingUp, UserRound, Users, Wallet, type LucideIcon } from "lucide-react";
import { Wordmark } from "@/components/ui/Logo";
import { cn } from "@/lib/cn";

interface AdminNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  group: string;
}

/** The admin hierarchy: Command, Growth, People, Partnerships, Revenue, Distribution, Operations. One shell, existing routes kept. */
export const ADMIN_NAV: AdminNavItem[] = [
  { group: "Command", href: "/admin", label: "Overview", icon: BarChart3 },
  { group: "Command", href: "/admin/actions", label: "Action queue", icon: Inbox },
  { group: "Command", href: "/admin/weekly", label: "Weekly review", icon: TrendingUp },
  { group: "Command", href: "/admin/briefing", label: "Briefing", icon: Bell },
  { group: "Command", href: "/admin/control-room", label: "Control Room", icon: Gauge },
  { group: "Growth", href: "/admin/growth/tracker", label: "Growth Tracker", icon: Target },
  { group: "Growth", href: "/admin/growth/markets", label: "Markets", icon: Globe2 },
  { group: "Growth", href: "/admin/growth/campuses", label: "Campuses", icon: GraduationCap },
  { group: "Growth", href: "/admin/insights", label: "Insights", icon: TrendingUp },
  { group: "Growth", href: "/admin/marketing", label: "Marketing", icon: Megaphone },
  { group: "Growth", href: "/admin/recommendation-seo", label: "Recommendation SEO", icon: BarChart3 },
  { group: "Growth", href: "/admin/experiments", label: "Experiments", icon: FlaskConical },
  { group: "People", href: "/admin/users", label: "People", icon: Users },
  { group: "People", href: "/admin/engagement/lifecycle", label: "Lifecycle", icon: Repeat },
  { group: "People", href: "/admin/people/ambassadors", label: "Ambassadors", icon: HeartHandshake },
  { group: "People", href: "/admin/people/creators", label: "Creators", icon: UserRound },
  { group: "Partnerships", href: "/admin/growth/prospects", label: "Prospects", icon: Handshake },
  { group: "Partnerships", href: "/admin/leads", label: "Leads", icon: Target },
  { group: "Revenue", href: "/admin/revenue/pricing", label: "Pricing", icon: Wallet },
  { group: "Revenue", href: "/admin/revenue/plus", label: "Plus surfaces", icon: Sparkles },
  { group: "Revenue", href: "/admin/revenue/sponsored", label: "Sponsored seats", icon: Briefcase },
  { group: "Revenue", href: "/admin/revenue/commissions", label: "Commissions", icon: Wallet },
  { group: "Distribution", href: "/admin/distribution/viral", label: "Viral assets", icon: Share2 },
  { group: "Distribution", href: "/admin/sources", label: "Sources", icon: ShieldCheck },
  { group: "Distribution", href: "/admin/collector-quarantine", label: "Quarantine review", icon: ShieldCheck },
  { group: "Operations", href: "/admin/operations/jobs", label: "Jobs", icon: Timer },
  { group: "Operations", href: "/admin/system", label: "System", icon: Activity },
  { group: "Operations", href: "/admin/letterheads", label: "Letterheads", icon: Landmark },
];

function subHash(cb: () => void) {
  window.addEventListener("hashchange", cb);
  window.addEventListener("popstate", cb);
  return () => {
    window.removeEventListener("hashchange", cb);
    window.removeEventListener("popstate", cb);
  };
}
function useHash() {
  return useSyncExternalStore(subHash, () => window.location.hash, () => "");
}

function isActive(item: AdminNavItem, path: string, hash: string) {
  const [p, h] = item.href.split("#");
  if (p !== "/admin" && (path === p || path.startsWith(`${p}/`))) return !h || hash === `#${h}`;
  if (p !== path) return false;
  if (h) return hash === `#${h}`;
  return !hash || !ADMIN_NAV.some((n) => n.href === `${path}${hash}`);
}

/** Admin chrome: sidebar on desktop and a scrollable tab strip on phones. Access is enforced by src/proxy.ts. */
export function AdminShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const hash = useHash();

  const link = (item: AdminNavItem, compact = false) => {
    const active = isActive(item, path, hash);
    const Icon = item.icon;
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex shrink-0 items-center gap-3 rounded-sm text-[14px] font-[560] transition-colors",
          compact ? "h-10 px-3.5" : "h-11 px-3",
          active ? "bg-surface text-ink shadow-1" : "text-ink-3 hover:bg-surface-3 hover:text-ink",
        )}
      >
        <Icon aria-hidden className="size-[18px] shrink-0" strokeWidth={1.8} />
        {item.label}
      </Link>
    );
  };

  return (
    <div className="min-h-dvh bg-bg lg:grid lg:grid-cols-[232px_minmax(0,1fr)]">
      <aside className="hidden border-r border-line bg-surface-2 px-3 pb-5 pt-6 lg:block" aria-label="Admin">
        <div className="sticky top-6 flex max-h-[calc(100dvh-3rem)] flex-col gap-1 overflow-y-auto">
          <Link href="/admin" className="mb-6 block rounded-sm px-3 py-1" aria-label="Providia admin overview">
            <Wordmark size={19} markClassName="size-6" className="gap-1.5" />
            <span className="mt-1.5 block text-[12px] font-medium text-ink-3">Admin</span>
          </Link>
          <nav aria-label="Admin sections" className="flex flex-col gap-1">
            {ADMIN_NAV.map((i, idx) => (
              <div key={i.href} className="flex flex-col gap-1">
                {(idx === 0 || ADMIN_NAV[idx - 1]!.group !== i.group) && <p className="mt-3 px-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-3">{i.group}</p>}
                {link(i)}
              </div>
            ))}
          </nav>
          <div className="my-3 h-px bg-line" />
        </div>
      </aside>

      <header className="sticky top-0 z-30 border-b border-line bg-bg/95 lg:hidden">
        <div className="flex h-14 items-center justify-between px-4">
          <Link href="/admin" className="inline-flex h-11 items-center gap-2" aria-label="Providia admin overview">
            <Wordmark size={17} markClassName="size-[22px]" className="gap-1.5" />
            <span className="rounded-full bg-surface-3 px-2 py-0.5 text-[12px] font-semibold text-ink-2">Admin</span>
          </Link>
          <Link href="/app" className="inline-flex h-11 items-center px-2 text-[14px] font-semibold text-accent-soft-ink">
            Open app
          </Link>
        </div>
        <nav aria-label="Admin sections" className="no-scrollbar -mt-1 flex gap-1.5 overflow-x-auto px-4 pb-2.5">
          {ADMIN_NAV.map((i) => link(i, true))}
        </nav>
      </header>

      <div className="min-w-0">{children}</div>
    </div>
  );
}
