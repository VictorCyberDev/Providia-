"use client";
import { useRouter } from "next/navigation";
import { motion, useScroll, useTransform } from "framer-motion";
import { Bookmark, BookmarkCheck, ChevronLeft, Share2 } from "lucide-react";
import { shareLink, useSave } from "./useSave";

/**
 * In-app article nav bar (phones): Back, then Save + Share. The short title fades
 * in once the H1 has scrolled away, and a 3px accent bar shows reading progress.
 */
export function ArticleTopBar({ title, slug, backHref, canSave = true }: { title: string; slug: string; backHref: string; canSave?: boolean }) {
  const router = useRouter();
  const { scrollY, scrollYProgress } = useScroll();
  const titleOpacity = useTransform(scrollY, [140, 200], [0, 1]);
  const { saved, toggle } = useSave(slug);

  const back = () => {
    if (window.history.length > 1) router.back();
    else router.push(backHref);
  };

  return (
    <div className="sticky top-0 z-30 -mx-5 -mt-4 mb-3 pt-safe sm:-mx-6 lg:hidden">
      <div aria-hidden className="hairline-b absolute inset-0 bg-[color-mix(in_srgb,var(--pv-bg)_90%,transparent)] backdrop-blur-[20px] backdrop-saturate-[1.6]" />
      <div className="relative flex h-[52px] items-center gap-1 px-2">
        <button type="button" onClick={back} aria-label="Back" className="grid size-11 shrink-0 place-items-center rounded-full text-ink active:scale-[0.92]">
          <ChevronLeft aria-hidden className="size-6" strokeWidth={2} />
        </button>
        <motion.span aria-hidden style={{ opacity: titleOpacity }} className="min-w-0 flex-1 truncate text-center text-[17px] font-[650] text-ink">
          {title}
        </motion.span>
        <div className="flex shrink-0 items-center gap-0.5">
          {canSave && (
            <button
              type="button"
              onClick={toggle}
              aria-pressed={saved}
              aria-label={saved ? "Saved — tap to remove" : "Save"}
              className="grid size-11 place-items-center rounded-full text-ink active:scale-[0.92]"
            >
              {saved ? <BookmarkCheck aria-hidden className="size-[22px] text-accent-soft-ink" /> : <Bookmark aria-hidden className="size-[22px]" />}
            </button>
          )}
          <button type="button" onClick={() => void shareLink(title, `/s/${slug}`)} aria-label="Share" className="grid size-11 place-items-center rounded-full text-ink active:scale-[0.92]">
            <Share2 aria-hidden className="size-[21px]" />
          </button>
        </div>
      </div>
      <motion.div aria-hidden style={{ scaleX: scrollYProgress }} className="absolute inset-x-0 bottom-0 h-[3px] origin-left bg-accent" />
    </div>
  );
}
