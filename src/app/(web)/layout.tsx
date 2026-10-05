import { SiteHeader } from "@/components/web/SiteHeader";
import { SiteFooter } from "@/components/web/SiteFooter";

/** Re-render public pages at least hourly so "days left" and open/closed lists stay current. */
export const revalidate = 3600;

/** Public web chrome: marketing header + the shared footer. Ad placeholders live only in this group. */
export default function WebLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main id="main" className="flex-1">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
