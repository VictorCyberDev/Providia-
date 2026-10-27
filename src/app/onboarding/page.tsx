import { ClientGate } from "@/components/auth/ClientGate";
import { GlobalOnboarding } from "@/components/onboarding/GlobalOnboarding";

export default function OnboardingPage() {
  return (
    <ClientGate>
      <GlobalOnboarding />
    </ClientGate>
  );
}
