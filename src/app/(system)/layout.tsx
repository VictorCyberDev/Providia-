import type { Metadata } from "next";

/** System pages: no app shell, no marketing chrome, no ads. */
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function SystemLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
