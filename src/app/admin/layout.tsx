import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/AdminShell";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Admin · Providia" }, robots: { index: false, follow: false } };

/** Admin: the proxy only lets in accounts listed in ADMIN_EMAILS (see src/proxy.ts). */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
