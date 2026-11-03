"use client";
import { AI_ON } from "@/lib/config";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { motion, useMotionValueEvent, useScroll } from "framer-motion";
import { Bell, MessageCircleQuestion } from "lucide-react";
import { navFor, sidebarActive, type NavItem } from "./nav";
import { useFlag } from "@/lib/useFlag";
import { InternalProbe } from "./InternalProbe";
import { PendingIntentRunner } from "@/components/context/PendingIntentRunner";
import { QuickPanel } from "./QuickPanel";
import { Wordmark } from "@/components/ui/Logo";
import { IconButton } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";
import { spring } from "@/lib/motion";
import { useHydrated, useStore, type State } from "@/lib/store";
import { OfflineBanner } from "./OfflineBanner";
import { DeletionBanner } from "@/components/account/DeletionBanner";

const selUser = (s: State) => s.user;
const selOnboarded = (s: State) => s.profile.onboarded;
const selUnread = (s: State) => s.notices.reduce((n, x) => n + (x.read ? 0 : 1), 0);
const selMaint = (s: State) => s.admin.maintenance;

/**
 * Logged-in chrome. The primary IA is deliberately limited to five concepts:
 * Home, Scholarships, Learn, Career and Profile (Home, Scholarships, Applications, Profile when SMART_HOME_V1 is on). Advanced tools still exist, but are
 * surfaced contextually inside those journeys instead of competing in permanent navigation.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const hydrated = useHydrated();
  const user = useStore(selUser);
  const items = navFor(useFlag("SMART_HOME_V1"));
  const onboarded = useStore(selOnboarded);
  const unread = useStore(selUnread);
  const maintenance = useStore(selMaint);
  const [quick, setQuick] = useState(false);
  const [askHidden, setAskHidden] = useState(false);
  const { scrollY } = useScroll();

  useMotionValueEvent(scrollY, "change", (y) => {
    const prev = scrollY.getPrevious() ?? 0;
    const hide = y > 80 && y > prev;
    if (Math.abs(y - prev) > 4 && hide !== askHidden) setAskHidden(hide);
  });

  useEffect(() => {
    if (!hydrated) return;
    if (!user) router.replace(`/login?next=${encodeURIComponent(path)}`);
    else if (!onboarded) router.replace("/onboarding");
    else if (maintenance) router.replace("/maintenance");
  }, [hydrated, user, onboarded, maintenance, path, router]);

  const ready = hydrated && user && onboarded;

  return (
    <div className="min-h-dvh lg:pl-[var(--pv-sidebar-w)]">
      <aside className="fixed bottom-0 left-0 top-7 z-40 hidden w-[var(--pv-sidebar-w)] flex-col border-r border-line bg-surface-2 px-3 pb-4 pt-5 lg:flex" aria-label="Primary">
        <Link href="/app" className="mb-7 flex h-11 items-center rounded-md px-3" aria-label="Providia home">
          <Wordmark />
        </Link>
        <nav aria-label="Main" className="flex flex-col gap-1">
          {items.map((item) => (
            <SideLink key={item.href} item={item} active={sidebarActive(path, items) === item.href} layoutId="side-active" />
          ))}
        </nav>
        <div className="mt-auto px-3 pb-1 pt-6">
          <p className="text-xs leading-5 text-ink-3">Tools appear inside the part of Providia where they are useful.</p>
        </div>
      </aside>

      <div className="fixed right-5 top-4 z-30 hidden items-center gap-1 lg:flex">
        <IconButton label={unread ? `Notifications, ${unread} unread` : "Notifications"} href="/app/notifications" variant="secondary">
          <span className="relative">
            <Bell className="size-5" strokeWidth={1.9} />
            {unread > 0 && <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-danger ring-2 ring-surface" />}
          </span>
        </IconButton>
      </div>

      <OfflineBanner />

      <main id="main" className="mx-auto w-full max-w-[var(--pv-content-max)] px-5 pb-[calc(var(--pv-tabbar-h)+env(safe-area-inset-bottom)+120px)] pt-4 sm:px-6 lg:px-10 lg:pb-16 lg:pt-10">
        {ready && <DeletionBanner />}
        {ready ? children : <ShellSkeleton />}
      </main>

      {AI_ON && <button
        type="button"
        aria-label="Ask a question"
        onClick={() => {
          haptic("tap");
          setQuick(true);
        }}
        data-hidden={askHidden || undefined}
        data-phone-off={!(path === "/app" || path.startsWith("/app/explore")) || undefined}
        className="fixed bottom-[calc(var(--pv-tabbar-h)+env(safe-area-inset-bottom)+14px)] right-4 z-40 inline-flex size-12 items-center justify-center gap-2 rounded-full bg-surface text-ink shadow-2 transition-[transform,opacity] duration-[380ms] ease-[var(--pv-ease-drawer)] active:scale-[0.94] data-[hidden]:pointer-events-none data-[hidden]:translate-y-[calc(100%+var(--pv-tabbar-h))] data-[hidden]:opacity-0 max-lg:data-[phone-off]:hidden lg:bottom-6 lg:right-6 lg:h-12 lg:w-auto lg:px-5 lg:text-[15px] lg:font-semibold"
      >
        <MessageCircleQuestion aria-hidden className="size-[22px] text-accent lg:size-5" strokeWidth={1.9} />
        <span className="hidden lg:inline">Ask</span>
      </button>}

      <nav aria-label="Primary" className="glass fixed inset-x-0 bottom-0 z-40 pb-safe hairline-t lg:hidden">
        <ul className="mx-auto grid h-[var(--pv-tabbar-h)] max-w-lg px-1" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
          {items.map((item) => {
            const active = item.match(path);
            const Icon = item.icon;
            return (
              <li key={item.href} className="flex">
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  onClick={() => haptic("select")}
                  className={cn("relative flex flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors", active ? "text-ink" : "text-ink-3")}
                >
                  <span className="relative grid h-8 w-14 place-items-center">
                    {active && <motion.span layoutId="tab-pill" transition={spring.snappy} className="absolute inset-0 rounded-full bg-accent-soft" />}
                    <Icon aria-hidden className={cn("relative size-[22px]", active && "text-accent-soft-ink")} strokeWidth={active ? 2.3 : 1.9} />
                  </span>
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <InternalProbe />
      <PendingIntentRunner />
      <QuickPanel open={quick} onClose={() => setQuick(false)} />
    </div>
  );
}

function SideLink({ item, active, layoutId }: { item: NavItem; active: boolean; layoutId: string }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn("relative flex h-11 items-center gap-3 rounded-md px-3 text-[15px] font-medium transition-colors", active ? "text-ink" : "text-ink-3 hover:bg-surface-3 hover:text-ink")}
    >
      {active && <motion.span layoutId={layoutId} transition={spring.snappy} className="absolute inset-0 rounded-md bg-surface shadow-1" />}
      <Icon aria-hidden className="relative size-5" strokeWidth={active ? 2.3 : 1.9} />
      <span className="relative">{item.label}</span>
    </Link>
  );
}

function ShellSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading" className="space-y-4">
      <div className="skeleton h-8 w-48 rounded-md" />
      <div className="skeleton h-40 w-full rounded-lg" />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="skeleton h-28 rounded-lg" />
        <div className="skeleton h-28 rounded-lg" />
      </div>
    </div>
  );
}
