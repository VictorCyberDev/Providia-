"use client";
import { useEffect, useState } from "react";
import { Hand } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SystemPage } from "@/components/system/SystemPage";
import { formatClock, useCountdown } from "./Countdown";

const START_MS = (14 * 60 + 32) * 1000; // 14:32, as on the Errors board (17.8)
const KEY = "pv:rate:until";

/** 17.8 — rate limit with a live countdown. Password/code tries pause; Google stays open. */
export function TooManyAttempts() {
  const [until, setUntil] = useState<number | null>(null);

  useEffect(() => {
    let t = 0;
    try {
      t = Number(window.sessionStorage.getItem(KEY) ?? 0);
    } catch {
      /* private mode */
    }
    if (!t || t < Date.now()) {
      t = Date.now() + START_MS;
      try {
        window.sessionStorage.setItem(KEY, String(t));
      } catch {
        /* ignore */
      }
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- client-only clock start (sessionStorage)
    setUntil(t);
  }, []);

  const left = useCountdown(until);
  const clock = left === null ? "14:32" : formatClock(left);
  const done = left === 0;

  return (
    <SystemPage
      tone="warn"
      icon={<Hand strokeWidth={1.8} />}
      title={done ? "You can try again now" : "Let’s slow down a little"}
      body={
        done ? (
          "Thanks for waiting. Log in with your password, or with Google."
        ) : (
          <>
            Too many tries in a short time. You can try again in{" "}
            <time className="tabular font-semibold text-ink" aria-hidden>
              {clock}
            </time>
            <span className="sr-only">about {Math.ceil((left ?? START_MS) / 60000)} minutes</span>, or log in with Google.
          </>
        )
      }
      actions={
        done ? (
          <>
            <Button href="/login/password" block>
              Log in with password
            </Button>
            <Button href="/signup/google" variant="text" block>
              Continue with Google
            </Button>
          </>
        ) : (
          <>
            <Button href="/signup/google" block>
              Continue with Google
            </Button>
            <Button href="/contact" variant="text" block>
              Get help
            </Button>
          </>
        )
      }
      footnote="This pause protects your account. We never unlock it by SMS or phone."
    />
  );
}
