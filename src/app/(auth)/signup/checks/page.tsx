import type { Metadata } from "next";
import { Suspense } from "react";
import { ClientGate } from "@/components/auth/ClientGate";
import { SignupChecks } from "@/components/auth/screens/SignupChecks";

export const metadata: Metadata = { title: "Two quick checks" };

export default function Page() {
  return (
    <Suspense>
      <ClientGate>
        <SignupChecks />
      </ClientGate>
    </Suspense>
  );
}
