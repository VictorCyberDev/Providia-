"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { authHeader } from "@/lib/supabase/client";

/** The applicant's answer to "we need a little more information" (0138). Shows only the signed-in user's own open question. */
export function InfoRequestCard() {
  const [req, setReq] = useState<{ id: string; message: string } | null>(null);
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  useEffect(() => {
    let off = false;
    void (async () => {
      const res = await fetch("/api/partners/ambassadors/info", { headers: await authHeader(), cache: "no-store" }).catch(() => null);
      const j = (await res?.json().catch(() => null)) as { request?: { id: string; message: string } | null } | null;
      if (!off) setReq(j?.request ?? null);
    })();
    return () => { off = true; };
  }, []);
  if (!req && state !== "sent") return null;
  if (state === "sent") return <p role="status" className="rounded-xl border border-line bg-surface-2 p-4 text-[14px]">Thank you. Your answer is with the team and added to your application.</p>;
  const submit = async () => {
    if (!req) return;
    setState("sending");
    const res = await fetch("/api/partners/ambassadors/info", { method: "POST", headers: { "Content-Type": "application/json", ...(await authHeader()) }, body: JSON.stringify({ requestId: req.id, response: text.trim() }) }).catch(() => null);
    setState(res?.ok ? "sent" : "error");
  };
  return (
    <section aria-labelledby="info-q" className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-6 shadow-1">
      <h2 id="info-q" className="text-[18px] font-[680]">A question from the Providia team</h2>
      <blockquote className="whitespace-pre-wrap border-l-4 border-line pl-3 text-[14px] text-ink-2">{req?.message}</blockquote>
      <label htmlFor="info-answer" className="text-[13px] font-semibold">Your answer</label>
      <textarea id="info-answer" className="min-h-28 rounded-lg border border-line bg-surface p-2 text-[14px]" value={text} maxLength={3000} onChange={(e) => setText(e.target.value)} />
      {state === "error" && <p role="alert" className="text-[13px] text-danger">That did not send. Check your answer (at least 10 characters) and try again.</p>}
      <div><Button disabled={state === "sending" || text.trim().length < 10} onClick={() => void submit()}>Send my answer</Button></div>
    </section>
  );
}
