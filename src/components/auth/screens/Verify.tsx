"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { spring, useCalmMotion } from "@/lib/motion";
import { AuthPage } from "../AuthPage";
import { CodeVerify } from "../CodeVerify";
import { afterSignupHref, completeSignup } from "../session";
import { clearDraft, getDraft } from "../signupDraft";
import { firstName } from "../validation";

/** 3.1–3.6 + 3B.x — verify the sign-up email, then create the account. */
export function Verify() {
  const router = useRouter();
  const [d] = useState(getDraft);
  const [done, setDone] = useState<{ first: string; isAdult: boolean } | null>(null);
  const [verified, setVerified] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const calm = useCalmMotion();

  useEffect(() => {
    if (!d.email || !d.terms) router.replace(d.email ? "/signup/checks" : "/signup");
  }, [d, router]);

  async function finishProfile() {
    setSaving(true);
    setSaveError(false);
    try {
      const user = await completeSignup(d);
      clearDraft();
      setDone({ first: firstName(user.fullName), isAdult: d.isAdult });
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  }

  if (!d.email) return null;

  if (verified && !done)
    return (
      <AuthPage
        back={false}
        title={saveError ? "Your email is verified" : "Finishing your profile"}
        subtitle={saveError ? "Your email is secure. We couldn’t save your confirmed country just yet." : "Saving your confirmed country and setting up your account…"}
        footer={
          <Button block loading={saving} onClick={() => void finishProfile()} data-testid="retry-profile-save">
            {saveError ? "Try again" : "Continue"}
          </Button>
        }
      >
        {saveError && <p role="alert" className="text-[14px] leading-[20px] text-danger">Your details are still saved. Check your connection and retry; you do not need another verification code.</p>}
      </AuthPage>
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
      onVerified={() => {
        setVerified(true);
        void finishProfile();
      }}
    />
  );
}
