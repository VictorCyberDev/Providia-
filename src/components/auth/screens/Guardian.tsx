"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { BadgeCheck, EyeOff, FileLock2, GraduationCap, MailCheck, UserRoundCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { DEMO_MODE } from "@/lib/config";
import { haptic } from "@/lib/haptics";
import { getState, setState, useStore, type State } from "@/lib/store";
import { AuthPage, DemoHint } from "../AuthPage";
import { StateIcon } from "../CodeVerify";
import { emailSchema, nameSchema } from "../validation";

const selGuardian = (s: State) => s.profile.guardian;

/** Demo: flip the guardian status to approved (uploads and AI drafting unlock). */
export function simulateGuardianApproval() {
  setState((s) => ({
    ...s,
    profile: { ...s.profile, guardian: { name: s.profile.guardian?.name || "Parent (sample)", email: s.profile.guardian?.email || "guardian@example.com", status: "approved" } },
  }));
  toast("Guardian approved (simulated). Uploads and AI drafting are unlocked.");
}

/** 12.2 simplified experience → 12.3 guardian consent by EMAIL LINK only (never SMS, n17). */
export function Guardian() {
  const router = useRouter();
  const guardian = useStore(selGuardian);
  const [step, setStep] = useState<"explain" | "form">(guardian?.status === "sent" || guardian?.status === "approved" ? "form" : "explain");
  const [name, setName] = useState(guardian?.name ?? "");
  const [email, setEmail] = useState(guardian?.email ?? "");
  const [errs, setErrs] = useState<{ name?: string; email?: string }>({});

  useEffect(() => {
    if (!getState().user) router.replace("/signup");
  }, [router]);

  function send() {
    const n = nameSchema.safeParse(name);
    const e = emailSchema.safeParse(email);
    const own = getState().user?.email;
    const next = {
      name: n.success ? undefined : "Enter their name so they know who’s asking.",
      email: !e.success ? e.error.issues[0]?.message : e.data.toLowerCase() === own ? "Use your parent’s or guardian’s own email, not yours." : undefined,
    };
    setErrs(next);
    if (next.name || next.email) {
      haptic("error");
      return;
    }
    setState((s) => ({ ...s, profile: { ...s.profile, guardian: { name: name.trim(), email: email.trim().toLowerCase(), status: "sent" } } }));
    haptic("success");
  }

  if (step === "explain") {
    const rows: Array<{ icon: ReactNode; text: string }> = [
      { icon: <EyeOff />, text: "No personalised ads, ever" },
      { icon: <UserRoundCheck />, text: "A parent or guardian approves your account" },
      { icon: <FileLock2 />, text: "We collect only what’s needed. No document uploads until they approve" },
      { icon: <GraduationCap />, text: "Scholarships for secondary students and new undergrads" },
    ];
    return (
      <AuthPage
        back="/age"
        title="A simpler, safer Providia"
        subtitle="Because you’re under 18, your account works a little differently."
        footer={
          <Button block onClick={() => setStep("form")} data-testid="guardian-continue">
            Continue
          </Button>
        }
      >
        <ul className="flex flex-col gap-4">
          {rows.map((r) => (
            <li key={r.text} className="flex items-start gap-3.5">
              <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-accent-soft text-accent-soft-ink [&_svg]:size-5 [&_svg]:stroke-[1.8]">
                {r.icon}
              </span>
              <span className="pt-2 text-[16px] leading-[22px] text-ink">{r.text}</span>
            </li>
          ))}
        </ul>
        <p className="text-[13px] leading-[18px] text-ink-3">You can browse scholarships straight away. Uploads and AI drafting unlock once your guardian approves.</p>
      </AuthPage>
    );
  }

  if (guardian && (guardian.status === "sent" || guardian.status === "approved"))
    return (
      <AuthPage
        back={false}
        icon={<StateIcon tone="accent">{guardian.status === "approved" ? <BadgeCheck /> : <MailCheck />}</StateIcon>}
        title={guardian.status === "approved" ? "Your guardian approved your account" : "Approval link sent"}
        subtitle={
          guardian.status === "approved" ? (
            "Uploads and AI drafting are unlocked. Thanks for setting this up safely."
          ) : (
            <>
              We emailed <b className="text-ink">{guardian.email}</b> a link to approve your account. It works for 7 days. You can browse scholarships while you wait.
            </>
          )
        }
        footer={
          <>
            <Button block onClick={() => router.push("/onboarding")} data-testid="guardian-next">
              Continue
            </Button>
            {guardian.status === "sent" && (
              <Button variant="text" block onClick={() => setState((s) => ({ ...s, profile: { ...s.profile, guardian: { ...guardian, status: "none" } } }))}>
                Change guardian’s email
              </Button>
            )}
          </>
        }
      >
        {DEMO_MODE && guardian.status === "sent" && (
          <DemoHint>
            Demo build: no email is sent.{" "}
            <button type="button" onClick={simulateGuardianApproval} className="font-semibold underline underline-offset-2" data-testid="simulate-guardian">
              Simulate guardian approval
            </button>
          </DemoHint>
        )}
      </AuthPage>
    );

  return (
    <AuthPage
      back={() => setStep("explain")}
      title="Ask a parent or guardian"
      subtitle="We’ll email them a link to approve your account. It takes them a minute."
      footer={
        <>
          <Button block onClick={send} data-testid="send-approval">
            Send approval link
          </Button>
          <Button variant="text" block href="/onboarding">
            I’ll do this later
          </Button>
        </>
      }
    >
      <TextField label="Their name" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} error={errs.name} />
      <TextField label="Their email" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} error={errs.email} />
      <p className="text-[13px] leading-[18px] text-ink-3">We’ll only use this email for approval and important account notices. You can browse scholarships while you wait. We never use SMS.</p>
    </AuthPage>
  );
}
