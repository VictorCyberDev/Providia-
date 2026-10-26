"use client";
import { useEffect, useState } from "react";
import { Check, Copy, Gift, Share2 } from "lucide-react";
import { SubPage } from "@/components/account/SubPage";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { PLUS } from "@/lib/company";
import { cn } from "@/lib/cn";
import { demoStage, ensureReferral, fetchTrackedInvite, INVITE_CHANNELS, inviteLink, STAGES, type InviteChannel } from "@/lib/referrals";
import { fetchReferralProgress } from "@/lib/supabase/client";
import { useHydrated, useStore, type State } from "@/lib/store";

const selReferral = (s: State) => s.referral;
const selTier = (s: State) => s.plan.tier;

/** Invite friends: your link, how many joined, and a stage tracker toward free Plus (the goal number stays private). */
export default function InvitePage() {
  const hydrated = useHydrated();
  const referral = useStore(selReferral);
  const tier = useStore(selTier);
  const [link, setLink] = useState("");
  const [server, setServer] = useState<{ confirmed: number; stage: number; rewarded: boolean } | null>(null);
  const [channel, setChannel] = useState<InviteChannel>("direct");

  useEffect(() => {
    if (!hydrated) return;
    setLink(inviteLink(ensureReferral().code)); // eslint-disable-line react-hooks/set-state-in-effect -- needs the browser origin
    // Signed in with a Providia account: the count and stage come from the server (the goal never leaves it).
    void fetchReferralProgress().then((p) => p && setServer(p));
  }, [hydrated]);

  const confirmed = server?.confirmed ?? referral?.confirmed ?? 0;
  const stage = server?.stage ?? demoStage(confirmed);
  const unlocked = stage === STAGES.length - 1;

  // Signed in: label the link with where it is shared (a tracked link from the server). Signed out: the plain link stays.
  const pickChannel = (c: InviteChannel) => {
    setChannel(c);
    if (server) void fetchTrackedInvite(c).then((u) => u && setLink(u));
  };

  const copy = () =>
    void navigator.clipboard?.writeText(link).then(
      () => toast("Invite link copied."),
      () => toast("Couldn’t copy in this browser.", { tone: "error" }),
    );
  const share = () =>
    void navigator
      .share?.({ title: "Join me on Providia", text: "I use Providia to find scholarships I actually qualify for. Join with my link:", url: link })
      .catch(() => {});

  return (
    <SubPage title="Invite friends" subtitle={`Get Providia Plus free for ${PLUS.referralRewardMonths} months when enough friends join with your link.`}>
      <div className="flex flex-col gap-8">
        <section className="flex flex-col gap-3 rounded-xl bg-surface p-5 shadow-1 sm:p-6" aria-labelledby="link-h">
          <h2 id="link-h" className="text-[17px] font-[650] text-ink">
            Your invite link
          </h2>
          {server && (
            <div role="group" aria-label="Where will you share it?" className="flex flex-wrap gap-2">
              {INVITE_CHANNELS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={channel === c.id}
                  onClick={() => pickChannel(c.id)}
                  className={cn("min-h-9 rounded-full px-3 text-[13px] font-semibold transition-colors", channel === c.id ? "bg-accent text-accent-ink" : "bg-surface-2 text-ink-2")}
                >
                  {c.label}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-center gap-2 rounded-md bg-surface-2 py-1.5 pl-3.5 pr-1.5">
            <span className="min-w-0 flex-1 truncate font-mono text-[14px] text-ink" data-testid="invite-link">
              {link || "…"}
            </span>
            <Button size="sm" variant="secondary" icon={<Copy />} onClick={copy} disabled={!link}>
              Copy
            </Button>
          </div>
          {typeof navigator !== "undefined" && "share" in navigator && (
            <Button variant="secondary" icon={<Share2 />} onClick={share} disabled={!link}>
              Share
            </Button>
          )}
          <p className="text-[13px] leading-5 text-ink-3">A friend counts once they create an account with your link, confirm their email and start using Providia, for example by saving an opportunity or starting a course. Joining alone does not count towards the reward.</p>
        </section>

        <section className="flex flex-col gap-4" aria-labelledby="progress-h">
          <div className="flex items-baseline justify-between gap-3 px-1">
            <h2 id="progress-h" className="text-[17px] font-[650] text-ink">
              Your progress
            </h2>
            <span className="tabular text-[14px] text-ink-3" data-testid="invite-count">
              {confirmed} friend{confirmed === 1 ? "" : "s"} active
            </span>
          </div>
          <ol className="flex flex-col rounded-xl bg-surface p-5 shadow-1" aria-label="Progress toward free Plus">
            {STAGES.map((st, i) => {
              const done = i <= stage;
              const current = i === stage;
              const last = i === STAGES.length - 1;
              return (
                <li key={st.title} className="flex gap-3" aria-current={current ? "step" : undefined}>
                  <div className="flex flex-col items-center" aria-hidden>
                    <span
                      className={cn(
                        "mt-0.5 grid size-6 shrink-0 place-items-center rounded-full transition-colors duration-300",
                        done ? "bg-accent text-accent-ink" : "bg-surface shadow-[inset_0_0_0_1.5px_var(--pv-line-strong)]",
                        last && done && "bg-gold text-white",
                      )}
                    >
                      {done && (last ? <Gift className="size-3.5" strokeWidth={2.2} /> : <Check className="size-3.5" strokeWidth={2.6} />)}
                    </span>
                    {!last && <span className={cn("my-1 min-h-[22px] w-px flex-1", i < stage ? "bg-accent" : "bg-line-strong")} />}
                  </div>
                  <div className={cn("flex flex-col pb-4", last && "pb-0")}>
                    <span className={cn("text-[15px] font-semibold", done ? "text-ink" : "text-ink-3")}>
                      {st.title}
                      <span className="sr-only">{done ? " — reached" : " — not yet"}</span>
                    </span>
                    {current && <span className="text-[13px] leading-5 text-ink-3">{st.body}</span>}
                  </div>
                </li>
              );
            })}
          </ol>
          {unlocked && tier === "plus" && (
            <p role="status" className="rounded-md bg-gold-soft px-4 py-3 text-[14px] leading-5 text-gold">
              Plus is on. Enjoy {PLUS.referralRewardMonths} free months.
            </p>
          )}
        </section>

        <p className="px-1 text-[13px] leading-5 text-ink-3">
          Only real new accounts count: one per person, with a confirmed email and real use. Fake or duplicate sign-ups don’t count and are held for review. See the Terms of Service for the full rules.
        </p>
      </div>
    </SubPage>
  );
}
