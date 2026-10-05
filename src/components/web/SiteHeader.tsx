"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, Menu, Search } from "lucide-react";
import { Button, IconButton } from "@/components/ui/Button";
import { Wordmark } from "@/components/ui/Logo";
import { Sheet } from "@/components/ui/Sheet";
import { cn } from "@/lib/cn";
import { useHydrated, useStore, type State } from "@/lib/store";
import { CurrencySwitch } from "@/components/ui/Money";

export const PUBLIC_NAV = [
  { label: "Scholarships", href: "/scholarships" },
  { label: "Countries", href: "/scholarships#countries" },
  { label: "How it works", href: "/#how-it-works" },
  { label: "Safety", href: "/#safety" },
  { label: "Pricing", href: "/pricing" },
  { label: "Get the app", href: "/install" },
];

const selUser = (s: State) => s.user;

/**
 * Public site header (LandingDesktop / LegalPage boards): transparent at the top,
 * glass once content scrolls under it. Desktop: nav + search + Log in / Get started.
 * Mobile: wordmark + Log in + a menu sheet.
 */
export function SiteHeader() {
  const path = usePathname();
  const hydrated = useHydrated();
  const user = useStore(selUser);
  const [scrolled, setScrolled] = useState(false);
  const [menu, setMenu] = useState(false);
  const signedIn = hydrated && Boolean(user);

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  const isActive = (href: string) => !href.includes("#") && (path === href || path.startsWith(href + "/"));

  return (
    <header
      className={cn(
        "sticky top-0 z-50 transition-[background-color,box-shadow,backdrop-filter] duration-200",
        scrolled ? "glass hairline-b" : "bg-transparent",
      )}
    >
      <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-6 px-5 lg:h-[76px] lg:gap-10 lg:px-16">
        <Link href="/" aria-label="Providia home" className="-ml-1 flex h-11 items-center rounded-md px-1">
          <Wordmark size={23} markClassName="size-[30px]" />
        </Link>

        <nav aria-label="Primary" className="hidden flex-1 items-center gap-7 text-[15px] font-[560] lg:flex">
          {PUBLIC_NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={isActive(n.href) ? "page" : undefined}
              className={cn("py-2 transition-colors hover:text-ink", isActive(n.href) ? "text-ink" : "text-ink-2")}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <span className="flex-1 lg:hidden" />

        <div className="flex items-center gap-2.5">
          <form action="/scholarships" role="search" className="relative hidden xl:block">
            <label htmlFor="site-search" className="sr-only">
              Search scholarships
            </label>
            <Search aria-hidden strokeWidth={1.8} className="pointer-events-none absolute left-3.5 top-1/2 size-[17px] -translate-y-1/2 text-ink-3" />
            <input
              id="site-search"
              name="q"
              type="search"
              placeholder="Search scholarships"
              className="h-10 w-[220px] rounded-sm bg-surface-2 pl-10 pr-3 text-[14px] text-ink placeholder:text-ink-3 focus:bg-surface focus:shadow-[0_0_0_2px_var(--pv-accent)] focus-visible:outline-none"
              style={{ fontSize: 14 }}
            />
          </form>
          <CurrencySwitch className="max-[380px]:hidden" />
          {signedIn ? (
            <Button href="/app" size="sm" iconRight={<ArrowRight aria-hidden />} className="max-sm:hidden">
              Open app
            </Button>
          ) : (
            <>
              <Button href="/login" variant="text" size="sm">
                Log in
              </Button>
              <Button href="/signup" size="sm" className="max-sm:hidden">
                Get started
              </Button>
            </>
          )}
          <IconButton label="Menu" onClick={() => setMenu(true)} className="-mr-2 lg:hidden">
            <Menu aria-hidden strokeWidth={1.8} className="size-6" />
          </IconButton>
        </div>
      </div>

      <Sheet open={menu} onClose={() => setMenu(false)} title="Menu">
        <form action="/scholarships" role="search" className="relative mb-4" onSubmit={() => setMenu(false)}>
          <label htmlFor="site-search-m" className="sr-only">
            Search scholarships
          </label>
          <Search aria-hidden strokeWidth={1.8} className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-ink-3" />
          <input
            id="site-search-m"
            name="q"
            type="search"
            placeholder="Search scholarships"
            className="h-[54px] w-full rounded-md border-[1.5px] border-line bg-surface pl-12 pr-4 text-ink placeholder:text-ink-3 focus:border-accent focus-visible:outline-none"
          />
        </form>
        <nav aria-label="Menu" className="-mx-2 flex flex-col">
          {PUBLIC_NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              onClick={() => setMenu(false)}
              className="flex h-[52px] items-center rounded-md px-3 text-[17px] font-[560] text-ink hover:bg-surface-2"
            >
              {n.label}
            </Link>
          ))}
          <Link href="/check" onClick={() => setMenu(false)} className="flex h-[52px] items-center rounded-md px-3 text-[17px] font-[560] text-ink hover:bg-surface-2">
            Check a scholarship
          </Link>
        </nav>
        <div className="mt-5 grid gap-2.5">
          {signedIn ? (
            <Button href="/app" block>
              Open app
            </Button>
          ) : (
            <>
              <Button href="/signup" block>
                Get started
              </Button>
              <Button href="/login" variant="secondary" block>
                Log in
              </Button>
            </>
          )}
        </div>
      </Sheet>
    </header>
  );
}
