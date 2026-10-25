import Link from "next/link";
import { schoolLabel, levelLabelOf, type CardCourse } from "@/lib/learn/catalogue";
import { Chip } from "./ui";

/** A thin catalogue card: title, one-line summary, the facts that decide whether to open it. No lesson bodies. */
export function CourseCard({ c }: { c: CardCourse }) {
  return (
    <li className="list-none">
      <article className="relative flex h-full flex-col gap-3 rounded-lg bg-surface p-5 shadow-1 ring-1 ring-transparent transition-shadow focus-within:ring-accent hover:ring-line">
        <div className="flex flex-wrap items-center gap-2">
          <Chip tone="accent">{schoolLabel(c.school)}</Chip>
          <Chip>{levelLabelOf(c.level)}</Chip>
        </div>
        <h2 className="text-[19px] font-[680] leading-[1.25] tracking-[-0.015em] text-ink">
          <Link href={`/learn/${c.slug}`} className="after:absolute after:inset-0 outline-offset-4 hover:underline">{c.title}</Link>
        </h2>
        <p className="line-clamp-3 text-[15px] leading-[22px] text-ink-2">{c.summary}</p>
        <p className="mt-auto pt-1 text-[13px] text-ink-3">
          {c.cluster} · {c.lessonCount} lessons · about {c.estimatedHours} h
        </p>
      </article>
    </li>
  );
}
