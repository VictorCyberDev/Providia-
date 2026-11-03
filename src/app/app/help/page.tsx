"use client";
import { useId, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, ChevronRight, LifeBuoy, Search, X } from "lucide-react";
import Link from "next/link";
import { SubPage } from "@/components/account/SubPage";
import { HELP_ARTICLES, type HelpArticle } from "@/components/account/helpArticles";
import { Button, IconButton } from "@/components/ui/Button";
import { ListRow } from "@/components/ui/ListRow";
import { Group } from "@/components/ui/Card";
import { StateView } from "@/components/ui/States";
import { useCalmMotion } from "@/lib/motion";
import { cn } from "@/lib/cn";

export default function HelpPage() {
  // "How Providia works" is linked from Profile and from the top of Help.
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const query = q.trim().toLowerCase();
  const results = useMemo(
    () => (query ? HELP_ARTICLES.filter((a) => `${a.q} ${a.a}`.toLowerCase().includes(query)) : HELP_ARTICLES.filter((a) => a.popular)),
    [query],
  );
  const more = useMemo(() => HELP_ARTICLES.filter((a) => !a.popular), []);

  return (
    <SubPage title="Help" subtitle="How can we help?">
      <div className="flex flex-col gap-6">
        <div role="search" className="relative">
          <label htmlFor="help-q" className="sr-only">
            Search help articles
          </label>
          <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-ink-3" strokeWidth={1.8} />
          <input
            id="help-q"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search help articles"
            className="h-[54px] w-full rounded-md border-[1.5px] border-line bg-surface pl-12 pr-12 text-[17px] text-ink placeholder:text-ink-3 focus:border-accent focus:shadow-[0_0_0_4px_var(--pv-accent-soft)] focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {q && (
            <IconButton label="Clear search" size="sm" className="absolute right-2 top-1/2 -translate-y-1/2" onClick={() => setQ("")}>
              <X className="size-4" />
            </IconButton>
          )}
        </div>

        <p className="px-1 text-[15px]"><Link href="/app/help/how-it-works" className="font-semibold text-accent-soft-ink underline">How Providia works</Link>: six short steps from sign-up to your application.</p>

        <section aria-live="polite">
          <h2 className="mb-2 px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">
            {query ? `${results.length} result${results.length === 1 ? "" : "s"}` : "Popular"}
          </h2>
          {results.length ? (
            <Faq items={results} open={open} setOpen={setOpen} />
          ) : (
            <div className="rounded-lg bg-surface shadow-1">
              <StateView
                compact
                icon={<Search />}
                title="No articles match that"
                body="Try a shorter word, like “code” or “delete”. Or ask a person."
                action={
                  <Button size="md" variant="secondary" href="/app/support">
                    Contact support
                  </Button>
                }
              />
            </div>
          )}
        </section>

        {!query && (
          <section>
            <h2 className="mb-2 px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">More answers</h2>
            <Faq items={more} open={open} setOpen={setOpen} />
          </section>
        )}

        <Group>
          <ListRow icon={<LifeBuoy strokeWidth={1.8} aria-hidden />} iconBg="text-accent-soft-ink" title="Contact support" subtitle="Status, chat and email" href="/app/support" />
        </Group>
      </div>
    </SubPage>
  );
}

function Faq({ items, open, setOpen }: { items: HelpArticle[]; open: string | null; setOpen: (id: string | null) => void }) {
  return (
    <ul className="overflow-hidden rounded-lg bg-surface shadow-1 [&>*+*]:hairline-t">
      {items.map((a) => (
        <FaqItem key={a.id} a={a} expanded={open === a.id} onToggle={() => setOpen(open === a.id ? null : a.id)} />
      ))}
    </ul>
  );
}

function FaqItem({ a, expanded, onToggle }: { a: HelpArticle; expanded: boolean; onToggle: () => void }) {
  const id = useId();
  const calm = useCalmMotion();
  return (
    <li>
      <h3>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={onToggle}
          className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left text-[15px] font-medium text-ink hover:bg-surface-2"
        >
          <span className="flex-1">{a.q}</span>
          <ChevronDown aria-hidden className={cn("size-[18px] shrink-0 text-ink-3 transition-transform duration-200", expanded && "rotate-180")} />
        </button>
      </h3>
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            id={id}
            initial={calm ? { opacity: 0 } : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: calm ? 0.1 : 0.2 }}
            className="px-4 pb-4"
          >
            <p className="text-[15px] leading-6 text-ink-2">{a.a}</p>
            {a.link && (
              <Link href={a.link.href} className="mt-2 inline-flex h-11 items-center gap-1 text-[15px] font-semibold text-accent-soft-ink hover:underline">
                {a.link.label}
                <ChevronRight aria-hidden className="size-4" />
              </Link>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}
