import type { Metadata } from "next";
import { Suspense } from "react";
import { ClientGate } from "@/components/auth/ClientGate";
import { Login } from "@/components/auth/screens/Login";

export const metadata: Metadata = { title: "Log in" };

export default function Page() {
  return (
    <Suspense>
      <ClientGate>
        <Login />
      </ClientGate>
    </Suspense>
  );
}
