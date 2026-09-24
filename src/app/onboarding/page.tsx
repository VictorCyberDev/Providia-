import { ClientGate } from "@/components/auth/ClientGate";
import { Onboarding } from "@/components/onboarding/Onboarding";

export default function OnboardingPage() {
  return (
    <ClientGate>
      <Onboarding />
    </ClientGate>
  );
}
