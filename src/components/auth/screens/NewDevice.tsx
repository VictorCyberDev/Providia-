"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { services } from "@/services";
import { CodeVerify } from "../CodeVerify";
import { safeNext, signInAccount } from "../session";
import { maskEmail } from "../validation";
import { getPendingLogin, setPendingLogin } from "./LoginPassword";

/** 4.3 — new or unrecognised device (or "Email me a code instead"). */
export function NewDevice() {
  const router = useRouter();
  const params = useSearchParams();
  const email = (params.get("email") ?? "").toLowerCase();
  const next = params.get("next");
  const byChoice = params.get("mode") === "code";
  const [pending] = useState(getPendingLogin);
  const q = `?email=${encodeURIComponent(email)}${next ? `&next=${encodeURIComponent(next)}` : ""}`;

  useEffect(() => {
    if (!email) router.replace("/login");
  }, [email, router]);

  if (!email) return null;

  return (
    <CodeVerify
      email={email}
      name=""
      purpose={byChoice ? "login" : "new-device"}
      primary="verify"
      back={`/login/password${q}`}
      editHref={`/login?email=${encodeURIComponent(email)}`}
      passwordHref={byChoice ? `/login/password${q}` : undefined}
      next={next}
      title={byChoice ? "Check your email" : "New device? Let’s check it’s you"}
      intro={
        <>
          {byChoice ? (
            <>
              We sent a 6-digit code to <b className="text-ink">{maskEmail(email)}</b>.
            </>
          ) : (
            <>
              We sent a code to <b className="text-ink">{maskEmail(email)}</b> because this is the first time you’ve logged in here.
            </>
          )}{" "}
          <span className="mt-2 block text-[15px] font-semibold text-ink-2">Never share this code. Providia will never ask for it.</span>
        </>
      }
      onVerified={async () => {
        const rec = await services.auth.account(email);
        if (!rec) {
          router.replace(`/login?email=${encodeURIComponent(email)}`);
          return;
        }
        signInAccount(rec, { staySignedIn: pending?.email === email ? pending.stay : true });
        setPendingLogin(null);
        router.push(safeNext(next));
      }}
    />
  );
}
