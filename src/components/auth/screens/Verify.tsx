"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { spring, useCalmMotion } from "@/lib/motion";
import { AuthPage } from "../AuthPage";
import { CodeVerify } from "../CodeVerify";
import { afterSignupHref, completeSignup, SignupTermsChangedError } from "../session";
import { clearDraft, getDraft } from "../signupDraft";
import { firstName } from "../validation";

/** 3.1–3.6 + 3B.x — verify the sign-up email, then create the account. */
export function Verify() {
  const router = useRouter();
  const [d] = useState(getDraft);
  const [done, setDone] = useState<{ first: string; isAdult: boolean } | null>(null);
  const [problem, setProblem] = useState<"save" | "terms" | null>(null);
  const [saving, setSaving] = useState(false);
  const calm = useCalmMotion();

  useEffect(() => {
    if (!d.email || !d.terms) router.replace(d.email ? "/signup/checks" : "/signup");
  }, [d, router]);

  async function finishVerifiedSignup() {
    setSaving(true);
    setProblem(null);
    try {
      const current = getDraft();
      const user = await completeSignup(current);
      clearDraft();
      setDone({ first: firstName(user.fullName), isAdult: current.isAdult });
    } catch (e) {
      // OTP succeeded. Preserve the verified session and allow review or retry.
      setProblem(e instanceof SignupTermsChangedError ? "terms" : "save");
    } finally {
      setSaving(false);
    }
  }

  if (!d.email) return null;
  if (problem === "terms") return (
    <AuthPage title="Review the updated Terms" back={false}
      subtitle="Your email has already been verified. Review and accept the current version before finishing."
      footer={<Button block onClick={() => window.location.replace("/signup/complete")}>Review the current Terms</Button>} />
  );
  if (problem === "save") return (
    <AuthPage back="/signup/checks" title="Email verified — one step remains"
      subtitle="Your country confirmation could not be saved. Your details are still here."
      footer={<>
        <Button block loading={saving} onClick={() => void finishVerifiedSignup()} data-testid="retry-signup-completion">Retry saving signup</Button>
        <Button block variant="text" href="/signup/email">Check country and details</Button>
      </>}
    ><p role="alert" className="text-[15px] text-ink-2">You do not need another email code to retry.</p></AuthPage>
  );

  if (done)
    return (
      <AuthPage
        back={false}
        center
        footer={
          <Button block onClick={() => router.push(afterSignupHref(done.isAdult))} data-testid="setup-profile">
            Set up my profile
          </Button>
        }
      >
        <div className="flex flex-1 flex-col items-center justify-center gap-5 py-10">
          <motion.span
            initial={calm ? { opacity: 0 } : { scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={calm ? { duration: 0.12 } : spring.bouncy}
            className="grid size-20 place-items-center rounded-full bg-accent text-accent-ink shadow-accent"
          >
            <Check aria-hidden className="size-10" strokeWidth={2.4} />
          </motion.span>
          <div className="space-y-2.5">
            <h1 className="text-[30px] font-[720] leading-[35px] tracking-[-0.03em] text-ink">Email verified</h1>
            <p className="text-base leading-[23px] text-ink-3">
              Welcome to Providia, {done.first}. Let’s find what fits you.
            </p>
          </div>
        </div>
      </AuthPage>
    );

  return (
    <CodeVerify
      email={d.email}
      name={d.fullName}
      purpose="signup"
      back="/signup/checks"
      editHref="/signup/email"
      onVerified={() => { void finishVerifiedSignup(); }}
    />
  );
}
