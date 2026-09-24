import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/AdminShell";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Admin · Providia" }, robots: { index: false, follow: false } };

/** Demo admin: not auth-gated. Phase 2: staff sign-in with 2FA, role-based access, audit log. */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
