import type { Metadata } from "next";
import { Suspense } from "react";
import { ClientGate } from "@/components/auth/ClientGate";
import { SignupGoogle } from "@/components/auth/screens/SignupGoogle";

export const metadata: Metadata = { title: "Complete your secure signup" };

export default function Page() {
  return (
    <Suspense>
      <ClientGate>
        <SignupGoogle />
      </ClientGate>
    </Suspense>
  );
}
