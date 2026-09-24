"use client";
import Link from "next/link";
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "quiet";
export type ButtonSize = "sm" | "md" | "lg";

const base =
  "relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap font-semibold tracking-[-0.01em] transition-[background-color,color,box-shadow,transform,opacity] duration-150 ease-standard active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45";
const variants: Record<ButtonVariant, string> = {
  primary: "bg-accent text-accent-ink hover:bg-accent-hover active:bg-accent-press shadow-[0_1px_0_rgb(255_255_255/0.18)_inset]",
  secondary: "bg-surface text-ink shadow-1 hover:bg-surface-2",
  ghost: "bg-transparent text-ink hover:bg-surface-3",
  quiet: "bg-surface-3 text-ink hover:bg-line-strong/40",
  danger: "bg-danger text-white hover:opacity-90",
};
const sizes: Record<ButtonSize, string> = {
  sm: "h-9 min-w-9 px-3.5 text-sm rounded-full",
  md: "h-11 min-w-11 px-5 text-[15px] rounded-full",
  lg: "h-14 min-w-14 px-7 text-base rounded-full",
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
  { variant = "primary", size = "md", loading, block, icon, iconRight, href, className, children, onClick, disabled, ...rest },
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
    return (
      <Link href={href} className={cls} onClick={() => haptic("tap")}>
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
    variant === "ghost" && "hover:bg-surface-3",
    variant === "quiet" && "bg-surface-3 hover:bg-line-strong/40",
    variant === "secondary" && "bg-surface shadow-1 hover:bg-surface-2",
    className,
  );
  if (href) {
    return (
      <Link href={href} aria-label={label} title={label} className={cls}>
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
