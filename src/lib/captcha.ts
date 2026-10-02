"use client";
/**
 * Bot protection on sign-in emails and password logins: Cloudflare Turnstile, checked by Supabase
 * (Authentication › Attack Protection › CAPTCHA). Off until NEXT_PUBLIC_TURNSTILE_SITE_KEY is set.
 * Usually invisible: a challenge only appears when Cloudflare is unsure.
 */
type Turnstile = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  execute: (id: string) => void;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
let script: Promise<void> | null = null;

function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  script ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      script = null;
      reject(new Error("captcha script"));
    };
    document.head.appendChild(s);
  });
  return script;
}

/** A fresh Turnstile token, or undefined when bot protection is off. */
export async function getCaptchaToken(): Promise<string | undefined> {
  if (!SITE_KEY || typeof window === "undefined") return undefined;
  await loadScript();
  const ts = window.turnstile;
  if (!ts) return undefined;
  const host = document.createElement("div");
  host.setAttribute("style", "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483647");
  document.body.appendChild(host);
  try {
    return await new Promise<string>((resolve, reject) => {
      const id = ts.render(host, {
        sitekey: SITE_KEY,
        appearance: "interaction-only",
        callback: (token: string) => resolve(token),
        "error-callback": () => reject(new Error("captcha failed")),
        "timeout-callback": () => reject(new Error("captcha timeout")),
      });
      setTimeout(() => {
        ts.remove(id);
        reject(new Error("captcha timeout"));
      }, 60_000);
    });
  } finally {
    setTimeout(() => host.remove(), 0);
  }
}
