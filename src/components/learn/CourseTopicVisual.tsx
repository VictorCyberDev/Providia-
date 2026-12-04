import Image from "next/image";

/** Version-safe teaching media: separate from versioned lesson JSON and
 * historical learner content hashes. A specific course image must explain
 * a real topic and must include a full text-only alternative.
 */
const media: Record<string, {
  src: string; alt: string; description: string; rights: string;
}> = {
  "how-to-find-scholarships": {
    src: "/course-assets/scholarship-source-verification-map.svg",
    alt: "Five evidence steps for finding genuine scholarships: profile goals, locate the official provider, read current eligibility, check fraud, and keep a verified deadline shortlist.",
    description: "Start by identifying your study level, field, destination and funding needs. Search original providers, not only copied listings. Read the correct year's eligibility, requirements and deadline from the provider. Check unsolicited offers, unexpected fees, suspicious domains and requests for documents. Keep an evidence-backed shortlist with verification dates and your own internal deadlines. Unknown requirements are not automatically satisfied, and no scholarship is guaranteed.",
    rights: "Original Providia educational diagram; no third-party marks or implied sponsorship.",
  },
};

export function CourseTopicVisual({ slug }: { slug: string }) {
  const entry = media[slug];
  if (!entry) return null;
  return (
    <figure className="mb-10 overflow-hidden rounded-xl border border-line bg-surface shadow-1" data-testid="learn-topic-visual">
      <Image src={entry.src} alt={entry.alt} width={1080} height={570}
        loading="lazy" sizes="(max-width: 768px) 100vw, 850px"
        className="h-auto w-full" />
      <figcaption className="space-y-2 px-4 py-3 text-[14px] leading-6 text-ink-2">
        <details>
          <summary className="min-h-11 cursor-pointer py-2 font-semibold text-ink">Full diagram explanation (text only)</summary>
          <p className="pb-2">{entry.description}</p>
        </details>
        <p className="text-[12px] text-ink-3">Image rights: {entry.rights}</p>
      </figcaption>
    </figure>
  );
}
