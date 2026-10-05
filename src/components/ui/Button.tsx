"use client";
import Link from "next/link";
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";
import { track } from "@/lib/analytics";

export type ButtonVariant = "primary" | "secondary" | "soft" | "text" | "ghost" | "danger" | "quiet";
export type ButtonSize = "sm" | "md" | "lg";

// Design System v1.0 · buttons: one primary per screen; press = scale .97 within 100ms.
const base =
  "relative inline-flex select-none items-center justify-center gap-2.5 whitespace-nowrap font-semibold tracking-[-0.01em] transition-[background-color,color,box-shadow,transform,opacity,filter] duration-150 ease-standard active:scale-[0.97] hover:brightness-[1.03] disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-5 [&_svg]:shrink-0";
const variants: Record<ButtonVariant, string> = {
  primary: "bg-accent text-accent-ink shadow-accent",
  secondary: "bg-surface text-ink border border-line shadow-[0_1px_2px_rgb(13_19_16/0.05)] hover:bg-surface-2",
  soft: "bg-accent-soft text-accent-soft-ink",
  text: "bg-transparent text-accent-soft-ink hover:bg-accent-soft",
  ghost: "bg-transparent text-ink hover:bg-surface-2",
  quiet: "bg-surface-2 text-ink hover:bg-surface-3",
  danger: "bg-danger-soft text-danger",
};
const sizes: Record<ButtonSize, string> = {
  sm: "h-10 min-w-10 px-4 text-[15px] rounded-sm [&_svg]:size-4",
  md: "h-11 min-w-11 px-5 text-[15px] rounded-[14px]",
  lg: "h-[54px] min-w-[54px] px-[22px] text-[17px] rounded-md",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  block?: boolean;
  icon?: ReactNode;
  iconRight?: ReactNode;
  href?: string;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "lg", loading, block, icon, iconRight, href, className, children, onClick, disabled, ...rest },
  ref,
) {
  const cls = cn(base, variants[variant], sizes[size], block && "w-full", className);
  const content = (
    <>
      {loading ? <Loader2 aria-hidden className="size-[1.1em] animate-spin" /> : icon}
      <span className={cn(loading && "opacity-90")}>{children}</span>
      {!loading && iconRight}
    </>
  );
  if (href && !disabled) {
    const linkProps = Object.fromEntries(Object.entries(rest).filter(([k]) => k.startsWith("data-") || k.startsWith("aria-") || k === "id" || k === "title"));
    return (
      <Link href={href} className={cls} onClick={() => haptic("tap")} {...linkProps}>
        {content}
      </Link>
    );
  }
  return (
    <button
      ref={ref}
      className={cls}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      onClick={(e) => {
        haptic("tap");
        onClick?.(e);
      }}
      {...rest}
    >
      {content}
    </button>
  );
});

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  variant?: "ghost" | "quiet" | "secondary";
  size?: "md" | "sm";
  href?: string;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, variant = "ghost", size = "md", className, children, href, onClick, ...rest },
  ref,
) {
  const cls = cn(
    "inline-flex shrink-0 items-center justify-center rounded-full text-ink transition-[background-color,transform] duration-150 active:scale-[0.92] disabled:opacity-40",
    size === "md" ? "size-11" : "size-9",
    variant === "ghost" && "hover:bg-surface-2",
    variant === "quiet" && "bg-surface-2 hover:bg-surface-3",
    variant === "secondary" && "bg-surface shadow-1 hover:bg-surface-2",
    className,
  );
  if (href) {
    return (
      <Link href={href} aria-label={label} title={label} className={cls} onClick={href.startsWith("/app/plan") ? () => track("upgrade_click") : undefined}>
        {children}
      </Link>
    );
  }
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={label}
      className={cls}
      onClick={(e) => {
        haptic("select");
        onClick?.(e);
      }}
      {...rest}
    >
      {children}
    </button>
  );
});
