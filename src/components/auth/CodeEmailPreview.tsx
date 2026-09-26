import { COMPANY } from "@/lib/company";
import { LogoMark } from "@/components/ui/Logo";
import type { CodePurpose } from "@/services/types";

const INTRO: Record<CodePurpose, string> = {
  signup: "Here’s your code to finish creating your Providia account.",
  "new-device": "Here’s your code to log in on a new device.",
  reset: "Here’s your code to set a new password.",
  login: "Here’s your code to log in.",
};

/**
 * 3.7 — the one transactional email (welcome + code together), shown as a preview in the demo hint.
 * Code in the subject and preheader; no images, one link, no tracking (n12).
 */
export function CodeEmailPreview({ code, name, purpose }: { code: string; name: string; purpose: CodePurpose }) {
  const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
  const first = name.split(" ")[0] || "there";
  return (
    <figure className="overflow-hidden rounded-md bg-surface text-left shadow-[inset_0_0_0_1px_var(--pv-line)]" aria-label="Preview of the code email">
      <dl className="grid grid-cols-[76px_1fr] gap-x-3 gap-y-1 bg-surface-2 px-4 py-3 text-[12px] leading-4">
        <dt className="text-ink-3">Subject</dt>
        <dd className="font-semibold text-ink">{spaced} is your Providia code</dd>
        <dt className="text-ink-3">Preheader</dt>
        <dd className="text-ink-2">
          {purpose === "signup" ? `Welcome, ${first}. ` : ""}This code expires in 10 minutes.
        </dd>
        <dt className="text-ink-3">From</dt>
        <dd className="text-ink-2">Providia{COMPANY.email("security") ? ` <${COMPANY.email("security")}>` : ""}</dd>
      </dl>
      <div className="flex flex-col gap-3 px-5 py-5">
        <span className="inline-flex items-center gap-1.5 text-[15px] font-[720] tracking-[-0.04em] text-ink">
          <LogoMark className="size-5" title="" /> providia
        </span>
        <p className="text-[19px] font-[700] tracking-[-0.02em] text-ink">{purpose === "signup" ? `Welcome, ${first}` : `Hi ${first}`}</p>
        <p className="text-[14px] leading-5 text-ink-2">{INTRO[purpose]}</p>
        <p className="tabular rounded-sm bg-surface-2 py-3 text-center text-[30px] font-[700] tracking-[0.12em] text-ink">{spaced}</p>
        <p className="text-[13px] leading-[18px] text-ink-2">
          It expires in 10 minutes. Or <span className="font-semibold text-accent-soft-ink underline">tap here to verify on this device</span>.
        </p>
        <p className="text-[13px] leading-[18px] text-ink-2">Providia will never ask you to share this code, by phone, chat or email.</p>
        <p className="text-[12px] leading-4 text-ink-3">If you didn’t request this, you can ignore this email. No account is created without the code.</p>
        <p className="hairline-t pt-3 text-[11px] leading-4 text-ink-3">{COMPANY.legalName}{COMPANY.address ? ` · ${COMPANY.address}` : ""} · Privacy · This is a security email, so it can’t be unsubscribed from.</p>
      </div>
    </figure>
  );
}
