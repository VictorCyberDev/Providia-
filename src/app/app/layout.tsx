import { AppShell } from "@/components/shell/AppShell";
import { LifecycleBoot } from "@/components/retention/LifecycleBoot";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <LifecycleBoot />
      <AppShell>{children}</AppShell>
    </>
  );
}
