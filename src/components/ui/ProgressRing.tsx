import type { CSSProperties } from "react";

/** Circular progress. The arc draws in from empty on mount (CSS @starting-style, strong ease-out). */
export function ProgressRing({ value, size = 44, stroke = 4, label, className }: { value: number; size?: number; stroke?: number; label: string; className?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${label}: ${Math.round(v * 100)}%`} className={className}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--pv-surface-3)" strokeWidth={stroke} />
      <circle
        className="pv-ring"
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--pv-accent)"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - v)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ "--c": c } as CSSProperties}
      />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" fontSize={size * 0.28} fontWeight={650} fill="var(--pv-ink)" className="tabular">
        {Math.round(v * 100)}
      </text>
    </svg>
  );
}
