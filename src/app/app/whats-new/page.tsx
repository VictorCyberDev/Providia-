"use client";
import { SubPage } from "@/components/account/SubPage";
import { CHANGELOG } from "@/components/account/helpArticles";
import { Badge } from "@/components/ui/Badge";

export default function WhatsNewPage() {
  return (
    <SubPage title="What’s new" subtitle="Small improvements, every couple of weeks.">
      <ol className="overflow-hidden rounded-lg bg-surface shadow-1 [&>*+*]:hairline-t">
        {CHANGELOG.map((c, i) => (
          <li key={c.v} className="flex gap-4 px-4 py-4">
            <div className="flex w-14 shrink-0 flex-col items-start gap-1.5">
              <Badge tone={i === 0 ? "accent" : "neutral"} className="tabular">
                {c.v}
              </Badge>
              <span className="text-[13px] text-ink-3 tabular">{c.date}</span>
            </div>
            <div className="min-w-0">
              <h2 className="text-[17px] font-semibold text-ink">{c.title}</h2>
              <p className="mt-0.5 text-[15px] leading-[22px] text-ink-2">{c.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </SubPage>
  );
}
