import { Wordmark } from "@/components/ui/Logo";
import { Button } from "@/components/ui/Button";

export default function Landing() {
  return (
    <main id="main" className="grid min-h-dvh place-items-center p-6">
      <div className="space-y-6 text-center">
        <Wordmark />
        <Button href="/signup" size="lg">Get started</Button>
      </div>
    </main>
  );
}
