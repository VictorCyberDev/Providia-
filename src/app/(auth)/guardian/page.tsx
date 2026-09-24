import type { Metadata } from "next";
import { Suspense } from "react";
import { ClientGate } from "@/components/auth/ClientGate";
import { Guardian } from "@/components/auth/screens/Guardian";

export const metadata: Metadata = { title: "Ask a parent or guardian" };

export default function Page() {
  return (
    <Suspense>
      <ClientGate>
        <Guardian />
      </ClientGate>
    </Suspense>
  );
}
