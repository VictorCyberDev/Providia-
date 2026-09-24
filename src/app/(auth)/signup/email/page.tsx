import type { Metadata } from "next";
import { Suspense } from "react";
import { ClientGate } from "@/components/auth/ClientGate";
import { SignupDetails } from "@/components/auth/screens/SignupDetails";

export const metadata: Metadata = { title: "Sign up with email" };

export default function Page() {
  return (
    <Suspense>
      <ClientGate>
        <SignupDetails />
      </ClientGate>
    </Suspense>
  );
}
