import type { Metadata } from "next";
import { Suspense } from "react";
import { ClientGate } from "@/components/auth/ClientGate";
import { LoginPassword } from "@/components/auth/screens/LoginPassword";

export const metadata: Metadata = { title: "Enter your password" };

export default function Page() {
  return (
    <Suspense>
      <ClientGate>
        <LoginPassword />
      </ClientGate>
    </Suspense>
  );
}
