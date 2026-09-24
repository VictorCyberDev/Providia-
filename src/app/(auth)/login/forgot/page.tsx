import type { Metadata } from "next";
import { Suspense } from "react";
import { ClientGate } from "@/components/auth/ClientGate";
import { Forgot } from "@/components/auth/screens/Forgot";

export const metadata: Metadata = { title: "Set a new password" };

export default function Page() {
  return (
    <Suspense>
      <ClientGate>
        <Forgot />
      </ClientGate>
    </Suspense>
  );
}
