"use client";
/**
 * ONE template for all 10 policy pages (LegalPage board, note n7):
 * change banner → sticky CONTENTS (desktop) / collapsible (mobile) → title + version
 * line → THE SHORT VERSION → bracketed sections for counsel → cookie table →
 * version history with Compare → related policies.
 */
import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertCircle, Ban, ChevronDown, ChevronRight, Eye, FileText, Info, Lock, Mail, Minus, Pencil, Plus, RefreshCw, Scale, ShieldCheck, Sparkles, Trash2, User, X } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { IconButton } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { CookieSettingsButton } from "@/components/consent/CookieSettingsButton";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import { POLICIES, STORAGE_TABLE, getPolicy, type PolicyVersion, type SummaryIcon } from "./legal-content";

const ICONS: Record<SummaryIcon, typeof Lock> = {
  lock: Lock,
  ban: Ban,
  sparkles: Sparkles,
  trash: Trash2,
  shield: ShieldCheck,
  scale: Scale,
  eye: Eye,
  refresh: RefreshCw,
  user: User,
  mail: Mail,
  file: FileText,
  alert: AlertCircle,
};

const d = (iso: string) => formatDate(iso).replace("Sept", "Sep");

export function LegalTemplate({ slug }: { slug: string }) {
  const p = getPolicy(slug);
  const toc = [{ id: "summary", title: "Summary" }, ...p.sections.map((s) => ({ id: s.id, title: s.title === "Cookies we use" ? "Cookies" : s.title })), { id: "version-history", title: "Version history" }];
  const [active, setActive] = useState("summary");
  const [banner, setBanner] = useState(true);
  const [compare, setCompare] = useState<{ cur: PolicyVersion; prev: PolicyVersion | null; upcoming?: boolean } | null>(null);

  useEffect(() => {
    const els = toc.map((t) => document.getElementById(t.id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (vis[0]) setActive(vis[0].target.id);
      },
      { rootMargin: "-90px 0px -60% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- toc is derived from the static slug
  }, [slug]);

  const related = POLICIES.filter((x) => x.slug !== slug);

  return (
    <div className="mx-auto max-w-[1440px] px-5 pb-16 pt-4 lg:px-[120px] lg:pb-20 lg:pt-6">
      {p.upcoming && banner && (
        <div role="status" className="mb-6 flex items-start gap-3.5 rounded-[18px] bg-accent-soft px-4 py-3.5 lg:items-center lg:px-[18px]">
          <Info aria-hidden strokeWidth={1.8} className="mt-0.5 size-5 shrink-0 text-accent-soft-ink lg:mt-0" />
          <p className="flex-1 text-[15px] leading-[21px] text-ink">
            <b className="font-semibold">
              Our {p.title} is changing on {d(p.upcoming.date)}.
            </b>{" "}
            {p.upcoming.what}{" "}
            <button
              type="button"
              onClick={() => setCompare({ cur: p.upcoming!.version, prev: p.versions[0] ?? null, upcoming: true })}
              className="font-semibold text-accent-soft-ink underline underline-offset-[3px]"
            >
              See what changed
            </button>
          </p>
          <IconButton label="Dismiss" size="sm" onClick={() => setBanner(false)} className="-my-1 -mr-1">
            <X aria-hidden className="size-4" />
          </IconButton>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-20">
        {/* Desktop: sticky contents */}
        <nav aria-label="Contents" className="hidden lg:block">
          <div className="sticky top-[100px] flex flex-col gap-2.5 text-[15px]">
            <span className="text-[12px] font-bold tracking-[0.04em] text-ink-3">CONTENTS</span>
            {toc.map((t) => (
              <a
                key={t.id}
                href={`#${t.id}`}
                aria-current={active === t.id ? "location" : undefined}
                className={cn("py-0.5 transition-colors hover:text-ink", active === t.id ? "font-[650] text-accent-soft-ink" : "font-medium text-ink-2")}
              >
                {t.title}
              </a>
            ))}
          </div>
        </nav>

        <div className="flex min-w-0 max-w-[820px] flex-col gap-8">
          <header className="flex flex-col gap-2.5">
            <h1 className="text-[34px] font-[740] leading-10 tracking-[-0.035em] lg:text-[56px] lg:leading-[60px] lg:tracking-[-0.045em]">{p.title}</h1>
            <p className="text-[15px] leading-[22px] text-ink-3">
              Version {p.version} · Last updated {d(p.updated)} ·{" "}
              <a href="#version-history" className="text-accent-soft-ink underline underline-offset-[3px]">
                Version history
              </a>{" "}
              ·{" "}
              <button type="button" disabled title="Not available in the demo" className="cursor-not-allowed text-ink-3 underline decoration-dotted underline-offset-[3px]">
                Download PDF
              </button>{" "}
              <span className="text-[13px]">(disabled in demo)</span>
            </p>
          </header>

          {/* Mobile: collapsible contents */}
          <details className="group rounded-md bg-surface shadow-1 lg:hidden">
            <summary className="flex h-[52px] cursor-pointer list-none items-center justify-between px-4 text-[15px] font-semibold [&::-webkit-details-marker]:hidden">
              Contents
              <ChevronDown aria-hidden className="size-5 text-ink-3 transition-transform group-open:rotate-180" />
            </summary>
            <ul className="px-2 pb-2">
              {toc.map((t) => (
                <li key={t.id}>
                  <a href={`#${t.id}`} className="flex h-11 items-center rounded-sm px-2 text-[15px] text-ink-2 hover:bg-surface-2">
                    {t.title}
                  </a>
                </li>
              ))}
            </ul>
          </details>

          <section id="summary" aria-labelledby="summary-h" className="scroll-mt-24 flex flex-col gap-4 rounded-[26px] bg-surface p-5 shadow-1 sm:p-7">
            <h2 id="summary-h" className="text-[13px] font-bold tracking-[0.04em] text-accent-soft-ink">
              THE SHORT VERSION
            </h2>
            <ul className="grid gap-4 sm:grid-cols-2">
              {p.summary.map((s) => {
                const Icon = ICONS[s.icon];
                return (
                  <li key={s.title} className="flex gap-3">
                    <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-accent-soft text-accent-soft-ink">
                      <Icon aria-hidden strokeWidth={1.8} className="size-[18px]" />
                    </span>
                    <span className="flex flex-col gap-0.5">
                      <span className="text-[16px] font-[650]">{s.title}</span>
                      <span className="text-[14px] leading-5 text-ink-3">{s.body}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="text-[13px] leading-[18px] text-ink-3">A plain-language summary. The full text below will govern once it’s written and reviewed.</p>
          </section>

          {p.sections.map((s) =>
            s.kind === "cookies" ? (
              <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`} className="scroll-mt-24 flex flex-col gap-3.5">
                <h2 id={`${s.id}-h`} className="text-[24px] font-[720] tracking-[-0.02em] lg:text-[28px]">
                  {s.title}
                </h2>
                <p className="text-[15px] leading-[22px] text-ink-3">
                  What this demo build actually stores on your device · checked 24 Sep 2026. Production will show a live table from our consent platform’s scan.
                </p>
                <CookieTable />
                <p className="text-[15px] text-ink-2">
                  Change your choice anytime in{" "}
                  <CookieSettingsButton className="font-semibold text-accent-soft-ink underline underline-offset-[3px]">Cookie settings</CookieSettingsButton>.
                </p>
              </section>
            ) : (
              <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`} className="scroll-mt-24 flex flex-col gap-3">
                <h2 id={`${s.id}-h`} className="text-[24px] font-[720] tracking-[-0.02em] lg:text-[28px]">
                  {s.title}
                </h2>
                <p className="text-[17px] leading-[27px] text-ink-2 lg:text-[18px] lg:leading-[29px]">{s.structure}</p>
              </section>
            ),
          )}

          <section id="version-history" aria-labelledby="vh-h" className="scroll-mt-24 flex flex-col gap-3.5">
            <h2 id="vh-h" className="text-[24px] font-[720] tracking-[-0.02em] lg:text-[28px]">
              Version history
            </h2>
            <ul className="flex flex-col gap-2.5">
              {p.versions.map((v, i) => (
                <li key={v.v} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-md bg-surface px-4 py-3.5 shadow-1 sm:flex-nowrap sm:px-[18px]">
                  <Badge tone={i === 0 ? "accent" : "neutral"}>v{v.v}</Badge>
                  <span className="text-[14px] text-ink-3 sm:w-[110px]">{d(v.date)}</span>
                  <span className="w-full text-[15px] sm:w-auto sm:flex-1">{v.summary}</span>
                  <button
                    type="button"
                    onClick={() => setCompare({ cur: v, prev: p.versions[i + 1] ?? null })}
                    className="inline-flex h-11 items-center text-[14px] font-semibold text-accent-soft-ink hover:underline sm:h-auto"
                  >
                    Compare<span className="sr-only"> version {v.v}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <nav aria-label="Other policies" className="grid gap-3 pt-2 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((r) => (
              <Link
                key={r.slug}
                href={`/${r.slug}`}
                className="flex min-h-[52px] items-center justify-between gap-2 rounded-md bg-surface px-[18px] py-3 text-[15px] font-semibold shadow-1 transition-transform active:scale-[0.98]"
              >
                {r.nav}
                <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-3" />
              </Link>
            ))}
          </nav>
        </div>
      </div>

      <Sheet
        open={compare !== null}
        onClose={() => setCompare(null)}
        title={compare ? (compare.prev ? `v${compare.prev.v} → v${compare.cur.v}` : `v${compare.cur.v}`) : "Compare"}
        description={compare ? `${compare.upcoming ? "Takes effect" : "Published"} ${d(compare.cur.date)} · ${compare.cur.summary}` : undefined}
      >
        {compare && (
          <div className="space-y-4">
            {!compare.prev && <p className="text-[15px] text-ink-2">This is the first version, so there’s nothing earlier to compare.</p>}
            <ul className="overflow-hidden rounded-lg bg-surface-2 [&>*+*]:hairline-t">
              {compare.cur.changes.map((c) => (
                <li key={c.text} className="flex gap-3 px-4 py-3.5">
                  <span
                    className={cn(
                      "mt-0.5 grid size-6 shrink-0 place-items-center rounded-full [&_svg]:size-3.5",
                      c.kind === "added" ? "bg-accent-soft text-accent-soft-ink" : c.kind === "changed" ? "bg-info-soft text-info" : "bg-surface-3 text-ink-2",
                    )}
                  >
                    {c.kind === "added" ? <Plus aria-hidden /> : c.kind === "changed" ? <Pencil aria-hidden /> : <Minus aria-hidden />}
                  </span>
                  <span className="text-[15px] leading-[22px]">
                    <b className="font-semibold capitalize">{c.kind}.</b> {c.text}
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-[13px] leading-[18px] text-ink-3">A summary of what changed. A line-by-line comparison will be available once the full text is final.</p>
          </div>
        )}
      </Sheet>
    </div>
  );
}

export function CookieTable() {
  return (
    <div tabIndex={0} role="region" aria-label="Cookies we use (scrolls sideways)" className="overflow-x-auto rounded-[20px] shadow-1">
      <table className="w-full min-w-[640px] border-collapse bg-surface text-left text-[14px]">
        <thead>
          <tr className="bg-surface-2">
            {["Name", "Type", "Category", "Purpose", "Expires"].map((h) => (
              <th key={h} scope="col" className="px-4 py-3 text-[12px] font-semibold uppercase tracking-[0.04em] text-ink-3">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {STORAGE_TABLE.map((r) => (
            <tr key={r.name + r.category} className="border-t border-line align-top">
              <td className="px-4 py-3 font-mono text-[13px]">{r.name}</td>
              <td className="px-4 py-3 text-ink-2">{r.type}</td>
              <td className="px-4 py-3">{r.category}</td>
              <td className="px-4 py-3 text-ink-2">{r.purpose}</td>
              <td className="px-4 py-3 text-ink-2">{r.expires}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
