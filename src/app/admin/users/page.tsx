import type { Metadata } from "next";
import { UsersAdmin } from "@/components/admin/UsersAdmin";

export const metadata: Metadata = { title: "People" };

export default function AdminUsersPage() {
  return <UsersAdmin />;
}
