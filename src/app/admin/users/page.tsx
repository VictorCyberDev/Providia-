import type { Metadata } from "next";
import { Suspense } from "react";
import { UsersAdmin } from "@/components/admin/UsersAdmin";

export const metadata: Metadata = { title: "People" };

export default function AdminUsersPage() {
  return (
    <Suspense>
      <UsersAdmin />
    </Suspense>
  );
}
