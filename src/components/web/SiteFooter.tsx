import { COMPANY } from "@/lib/company";
import Link from "next/link";
import { Wordmark } from "@/components/ui/Logo";
import { publicNav } from "@/components/shell/publicNav";
import { CookieSettingsButton } from "@/components/consent/CookieSettingsButton";

const COLUMNS: Array<{ title: string; links: Array<{ label: string; href: string }> }> = [
  {
    title: "Find scholarships",
    links: [
      { label: "Browse by country", href: "/scholarships#countries" },
      { label: "Undergraduate", href: "/scholarships/for/undergraduate" },
      { label: "Masters and PhD", href: "/scholarships/for/masters-and-phd" },
      { label: "Fully funded", href: "/scholarships/for/fully-funded" },
      { label: "Closing soon", href: "/scholarships/for/closing-soon" },
      { label: "Guides", href: "/guides" },
      { label: "Recommendation letters", href: "/recommendation-letters" },
      { label: "350 university document drafts", href: "/university-document-templates" },
      { label: "Free referee request tool", href: "/tools/scholarship-recommendation-letter" },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "About", href: "/about" },
      { label: "Contact", href: "/contact" },
      { label: "Partners", href: "/partners" },
      { label: "Editorial Policy", href: "/editorial" },
      { label: "Methodology", href: "/methodology" },
      { label: "Advertise with us", href: "/advertise" },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Privacy Policy", href: "/privacy" },
      { label: "Cookie Policy", href: "/cookies" },
      { label: "Terms", href: "/terms" },
      { label: "Disclaimer", href: "/disclaimer" },
    ],
  },
];

const BOTTOM = [
  { label: "Accessibility", href: "/accessibility" },
  { label: "Security", href: "/security" },
  { label: "AI Usage Policy", href: "/ai-policy" },
  { label: "Status", href: "/status" },
];

const link = "inline-flex min-h-8 items-center text-[15px] text-ink-2 transition-colors hover:text-ink";

/** Shared public footer (one component, so no page can miss "Cookie settings"). */
export function SiteFooter() {
  const columns = [{ title: "Product", links: publicNav().footerProduct }, ...COLUMNS];
  return (
    <footer className="bg-surface hairline-t">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-9 px-5 pb-10 pt-12 lg:px-16 lg:pt-14">
        <div className="grid grid-cols-2 gap-x-6 gap-y-9 md:grid-cols-[1.4fr_1fr_1fr_1fr_1fr] md:gap-10">
          <div className="col-span-2 flex flex-col gap-3 md:col-span-1">
            <Link href="/" aria-label="Providia home" className="self-start">
              <Wordmark size={22} markClassName="size-7" />
            </Link>
            <p className="max-w-[300px] text-[14px] leading-[21px] text-ink-3">
              Find the right opportunity, get ready for it, and move forward. Providia never asks for application fees or bank details to apply.
            </p>
          </div>
          {columns.map((col) => (
            <nav key={col.title} aria-label={col.title} className="flex flex-col gap-1.5">
              <h2 className="mb-1 text-[13px] font-bold uppercase tracking-[0.04em] text-ink-3">{col.title}</h2>
              {col.links.map((l) => (
                <Link key={l.href} href={l.href} className={link}>
                  {l.label}
                </Link>
              ))}
              {col.title === "Legal" && <CookieSettingsButton className={`${link} text-left`} />}
            </nav>
          ))}
        </div>
        <div className="flex flex-col gap-3 pt-5 text-[13px] text-ink-3 hairline-t md:flex-row md:items-center md:justify-between">
          <span>
            © {new Date().getFullYear()} {COMPANY.legalName}
            {COMPANY.address ? ` · ${COMPANY.address}` : ""}
          </span>
          <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
            {BOTTOM.map((l, i) => (
              <span key={l.href} className="inline-flex items-center gap-1.5">
                {i > 0 && <span aria-hidden>·</span>}
                <Link href={l.href} className="inline-flex min-h-8 items-center hover:text-ink">
                  {l.label}
                </Link>
              </span>
            ))}
          </span>
        </div>
      </div>
    </footer>
  );
}
