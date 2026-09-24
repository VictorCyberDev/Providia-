import type { Metadata } from "next";
import { Suspense } from "react";
import { ClientGate } from "@/components/auth/ClientGate";
import { SignupStart } from "@/components/auth/screens/SignupStart";

export const metadata: Metadata = { title: "Create your account" };

export default function Page() {
  return (
    <Suspense>
      <ClientGate>
        <SignupStart />
      </ClientGate>
    </Suspense>
  );
}
