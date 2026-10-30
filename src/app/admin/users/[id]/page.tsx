import type { Metadata } from "next";
import { UserDetail } from "@/components/admin/UserDetail";

export const metadata: Metadata = { title: "Person" };

export default async function AdminUserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <UserDetail id={id} />;
}
