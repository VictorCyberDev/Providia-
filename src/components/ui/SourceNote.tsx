import { cn } from "@/lib/cn";

const day = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(t)) : null;
};

/** "From Career Intelligence · as of 24 Oct". The date is the one the source recorded; with none, no date is shown. */
export function SourceNote({ label, asOf, className }: { label: string; asOf?: string | null; className?: string }) {
  const d = asOf ? day(asOf) : null;
  return (
    <span className={cn("pv-meta", className)}>
      From {label}
      {d ? ` · as of ${d}` : ""}
    </span>
  );
}
