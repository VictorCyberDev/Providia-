import type { ReactNode } from "react";

export function GuidingStar({ className = "size-4", title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true}>
      {title ? <title>{title}</title> : null}
      <path d="M12 1.8c.72 6.05 4.15 9.48 10.2 10.2C16.15 12.72 12.72 16.15 12 22.2 11.28 16.15 7.85 12.72 1.8 12 7.85 11.28 11.28 7.85 12 1.8Z" fill="currentColor" />
    </svg>
  );
}

export function ProvidiaPath({ className = "h-20 w-full", title }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 720 120" preserveAspectRatio="none" className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true}>
      {title ? <title>{title}</title> : null}
      <path d="M8 91 C118 91 118 29 226 29 S338 91 448 91 S558 29 712 29" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <circle cx="8" cy="91" r="5" fill="currentColor" />
      <circle cx="226" cy="29" r="5" fill="currentColor" />
      <circle cx="448" cy="91" r="5" fill="currentColor" />
      <circle cx="712" cy="29" r="5" fill="currentColor" />
    </svg>
  );
}

export function OpenArc({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`relative overflow-hidden rounded-[38px_38px_38px_10px] border border-line bg-surface ${className}`}>
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-48 rounded-full border-[22px] border-accent-soft" />
      {children}
    </div>
  );
}

export function ProvidiaWindow({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`overflow-hidden rounded-[34%_34%_34%_8%/24%_24%_24%_10%] ${className}`}>{children}</div>;
}
