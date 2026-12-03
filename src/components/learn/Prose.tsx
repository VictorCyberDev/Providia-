import type { ReactNode } from "react";
import { courseAssetLink, splitCourseInline } from "@/lib/learn/course-asset-links";
import { parseBlocks } from "@/lib/learn/markdown";

/**
 * Renders course text (a small Markdown subset) as semantic HTML on the server, with no client JavaScript and no raw HTML:
 * paragraphs, ## and ### headings, bullet and numbered lists, blockquotes, fenced code, simple tables, `code`, **bold**, *italic*
 * and HTTPS links. Only explicitly opted-in lesson guidance may link to same-origin course attachments. Everything else is plain text, and React escapes it.
 */
export function Inline({ text, allowCourseAssets = false }: { text: string; allowCourseAssets?: boolean }): ReactNode {
  const parts = splitCourseInline(text, allowCourseAssets);
  return parts.map((p, k) => {
    if (!p) return null;
    if (p.startsWith("`") && p.endsWith("`") && p.length > 2) return <code key={k} className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[0.9em] text-ink">{p.slice(1, -1)}</code>;
    if (p.startsWith("**") && p.endsWith("**") && p.length > 4) return <strong key={k} className="font-semibold text-ink">{p.slice(2, -2)}</strong>;
    if (p.startsWith("*") && p.endsWith("*") && p.length > 2) return <em key={k}>{p.slice(1, -1)}</em>;
    const link = /^\[([^\]]+)\]\((https:\/\/[^)\s]+)\)$/.exec(p);
    if (link) return <a key={k} href={link[2]} rel="noopener noreferrer nofollow" className="text-accent-soft-ink underline underline-offset-2">{link[1]}</a>;
    const asset = allowCourseAssets ? courseAssetLink(p) : null;
    if (asset) return <a key={k} href={asset.href} className="text-accent-soft-ink underline underline-offset-2">{asset.label}</a>;
    return p;
  });
}

export function Prose({ text, className = "", allowCourseAssets = false }: { text: string; className?: string; allowCourseAssets?: boolean }) {
  return (
    <div className={`flex flex-col gap-4 text-[17px] leading-[1.65] text-ink-2 ${className}`}>
      {parseBlocks(text).map((b, k) => {
        switch (b.t) {
          case "p":
            return <p key={k}><Inline text={b.text} allowCourseAssets={allowCourseAssets} /></p>;
          case "h":
            return b.level === 3 ? <h3 key={k} className="mt-2 text-[19px] font-[680] leading-7 tracking-[-0.01em] text-ink"><Inline text={b.text} /></h3> : <h4 key={k} className="mt-1 text-[17px] font-semibold text-ink"><Inline text={b.text} /></h4>;
          case "ul":
            return <ul key={k} className="list-disc space-y-1.5 pl-6">{b.items.map((x, j) => <li key={j}><Inline text={x} /></li>)}</ul>;
          case "ol":
            return <ol key={k} className="list-decimal space-y-1.5 pl-6">{b.items.map((x, j) => <li key={j}><Inline text={x} /></li>)}</ol>;
          case "quote":
            return <blockquote key={k} className="border-l-[3px] border-accent pl-4 italic"><Inline text={b.text} /></blockquote>;
          case "code":
            return <pre key={k} tabIndex={0} className="overflow-x-auto rounded-md bg-surface-2 p-4 font-mono text-[14px] leading-6 text-ink"><code>{b.text}</code></pre>;
          case "table":
            return (
              <div key={k} className="overflow-x-auto" tabIndex={0} role="region" aria-label="Table">
                <table className="w-full min-w-[420px] border-collapse text-left text-[15px]">
                  <thead><tr>{b.head.map((c, j) => <th key={j} scope="col" className="border-b border-line px-3 py-2 font-semibold text-ink"><Inline text={c} /></th>)}</tr></thead>
                  <tbody>{b.rows.map((r, ri) => <tr key={ri}>{r.map((c, j) => <td key={j} className="border-b border-line px-3 py-2 align-top"><Inline text={c} /></td>)}</tr>)}</tbody>
                </table>
              </div>
            );
        }
      })}
    </div>
  );
}
