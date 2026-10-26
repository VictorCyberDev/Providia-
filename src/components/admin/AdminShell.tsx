"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore, type ReactNode } from "react";
import { Activity, BarChart3, Bell, FlaskConical, Gauge, Landmark, Megaphone, ShieldCheck, Target, TrendingUp, Users, type LucideIcon } from "lucide-react";
import { Wordmark } from "@/components/ui/Logo";
import { cn } from "@/lib/cn";

interface AdminNavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

export const ADMIN_NAV: AdminNavItem[] = [
  { href: "/admin", label: "Overview", icon: BarChart3 },
  { href: "/admin/briefing", label: "Briefing", icon: Bell },
  { href: "/admin/control-room", label: "Control Room", icon: Gauge },
  { href: "/admin/leads", label: "Leads", icon: Target },
  { href: "/admin/sources", label: "Sources", icon: ShieldCheck },
  { href: "/admin/insights", label: "Insights", icon: TrendingUp },
  { href: "/admin/marketing", label: "Marketing", icon: Megaphone },
  { href: "/admin/experiments", label: "Experiments", icon: FlaskConical },
  { href: "/admin/users", label: "People", icon: Users },
  { href: "/admin/letterheads", label: "Letterheads", icon: Landmark },
  { href: "/admin/system", label: "System", icon: Activity },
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
        <div className="sticky top-6 flex flex-col gap-1">
          <Link href="/admin" className="mb-6 block rounded-sm px-3 py-1" aria-label="Providia admin overview">
            <Wordmark size={19} markClassName="size-6" className="gap-1.5" />
            <span className="mt-1.5 block text-[12px] font-medium text-ink-3">Admin</span>
          </Link>
          <nav aria-label="Admin sections" className="flex flex-col gap-1">
            {ADMIN_NAV.map((i) => link(i))}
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
