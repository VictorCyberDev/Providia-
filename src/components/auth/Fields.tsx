"use client";
import { forwardRef, useId, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { ChevronDown, Eye, EyeOff, Lock, MessageSquareOff, PhoneCall, ShieldQuestion, UserRoundCheck } from "lucide-react";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/cn";
import { countryOption } from "./countries";
import { emailTypo, passwordStrength, type Strength } from "./validation";

const boxBase = "flex h-[54px] items-center gap-2.5 rounded-md border-[1.5px] bg-surface px-4 transition-[border-color,box-shadow] duration-150";
const boxOk = "border-line focus-within:border-accent focus-within:shadow-[0_0_0_4px_var(--pv-accent-soft)]";
const boxBad = "border-danger shadow-[0_0_0_4px_var(--pv-danger-soft)]";
const boxCls = (invalid: unknown, extra?: string) => cn(boxBase, invalid ? boxBad : boxOk, extra);
const bare = "h-full min-w-0 flex-1 bg-transparent text-[17px] text-ink outline-none placeholder:text-ink-3 focus-visible:outline-none";

function Message({ id, error, hint }: { id: string; error?: string | null; hint?: ReactNode }) {
  if (error)
    return (
      <p id={`${id}-err`} role="alert" className="text-[13px] leading-[18px] text-danger">
        {error}
      </p>
    );
  if (hint)
    return (
      <div id={`${id}-hint`} className="text-[13px] leading-[18px] text-ink-3">
        {hint}
      </div>
    );
  return null;
}

/* ---------- Email with "Did you mean gmail.com? Fix it" ---------- */

export function EmailField({
  value,
  onChange,
  error,
  okHint,
  label = "Email",
  autoFocus,
  onEnter,
}: {
  value: string;
  onChange: (v: string) => void;
  error?: string | null;
  okHint?: string;
  label?: string;
  autoFocus?: boolean;
  onEnter?: () => void;
}) {
  const id = useId();
  const [touched, setTouched] = useState(false);
  const typo = touched ? emailTypo(value) : null;
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-[560] text-ink-2">
        {label}
      </label>
      <div className={boxCls(error)}>
        <input
          id={id}
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus={autoFocus}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => setTouched(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && onEnter) {
              e.preventDefault();
              setTouched(true);
              onEnter();
            }
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-err` : okHint ? `${id}-hint` : undefined}
          className={bare}
        />
      </div>
      {typo && !error ? (
        <div role="status" className="flex min-h-11 items-center gap-2 rounded-sm bg-warning-soft py-1.5 pl-3 pr-1.5 text-sm text-ink-2">
          <span>
            Did you mean <b className="font-semibold text-ink">{typo.domain}</b>?
          </span>
          <button type="button" onClick={() => onChange(typo.fixed)} className="ml-auto h-[30px] rounded-full bg-surface px-3 text-[13px] font-[650] text-warning shadow-[inset_0_0_0_1px_var(--pv-line)]">
            Fix it
          </button>
        </div>
      ) : (
        <Message id={id} error={error} hint={okHint} />
      )}
    </div>
  );
}

/* ---------- Phone: country code prefix + "Not verified" chip ---------- */

export function PhoneField({
  value,
  onChange,
  country,
  onPickCountry,
  error,
  onWhy,
}: {
  value: string;
  onChange: (v: string) => void;
  country: string;
  onPickCountry: () => void;
  error?: string | null;
  onWhy: () => void;
}) {
  const id = useId();
  const c = countryOption(country);
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-[560] text-ink-2">
        Phone number
      </label>
      <div className={boxCls(error, "pl-1.5")}>
        <button
          type="button"
          onClick={onPickCountry}
          aria-label={c ? `Country code ${c.dial}, ${c.name}. Change` : "Choose country code"}
          className="flex h-10 shrink-0 items-center gap-1.5 rounded-[11px] px-2.5 text-base font-semibold text-ink hover:bg-surface-2"
        >
          {c ? (
            <>
              <span aria-hidden className="text-lg leading-none">
                {c.flag}
              </span>
              <span className="tabular">{c.dial}</span>
            </>
          ) : (
            <span className="text-ink-3">Code</span>
          )}
          <ChevronDown aria-hidden className="size-3.5 text-ink-3" strokeWidth={2} />
        </button>
        <span aria-hidden className="h-7 w-px bg-line" />
        <input
          id={id}
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          placeholder={country === "NG" ? "803 555 0142" : ""}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-nv ${error ? `${id}-err ` : ""}${id}-hint`}
          className={cn(bare, "tabular")}
        />
        <span id={`${id}-nv`} className="inline-flex h-6 shrink-0 items-center rounded-full bg-surface-2 px-2.5 text-xs font-semibold text-ink-2">
          Not verified
        </span>
      </div>
      {error && (
        <p id={`${id}-err`} role="alert" className="text-[13px] leading-[18px] text-danger">
          {error}
        </p>
      )}
      <p id={`${id}-hint`} className="text-[13px] leading-[18px] text-ink-3">
        Used only to contact you about your applications and to help recover your account. Never shared.{" "}
        <button type="button" onClick={onWhy} className="font-semibold text-accent-soft-ink underline-offset-2 hover:underline">
          Why we ask
        </button>
      </p>
    </div>
  );
}

/** 2.8 — "Why we ask for your phone" sheet. */
export function WhyWeAskSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const rows: Array<{ icon: ReactNode; text: string }> = [
    { icon: <PhoneCall />, text: "So our support team can reach you about an application, if you ask us to." },
    { icon: <UserRoundCheck />, text: "To help confirm it’s you if you lose access to your email." },
    { icon: <MessageSquareOff />, text: "We never send SMS or WhatsApp codes, marketing texts, or share your number." },
    { icon: <ShieldQuestion />, text: "We don’t verify it, so it’s never used to log in." },
  ];
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Why we ask for your phone"
      footer={
        <Button block onClick={onClose}>
          Got it
        </Button>
      }
    >
      <ul className="flex flex-col gap-4 pt-2">
        {rows.map((r) => (
          <li key={r.text} className="flex items-start gap-3.5">
            <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-accent-soft text-accent-soft-ink [&_svg]:size-[18px] [&_svg]:stroke-[1.8]">
              {r.icon}
            </span>
            <span className="pt-1.5 text-[15px] leading-[21px] text-ink">{r.text}</span>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

/* ---------- Password with show/hide + strength meter ---------- */

export const PasswordField = forwardRef<
  HTMLInputElement,
  {
    value: string;
    onChange: (v: string) => void;
    label?: string;
    error?: string | null;
    meter?: boolean;
    personal?: string[];
    autoComplete?: "new-password" | "current-password";
    hint?: ReactNode;
  } & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">
>(function PasswordField({ value, onChange, label = "Password", error, meter, personal = [], autoComplete = "new-password", hint, ...rest }, ref) {
  const id = useId();
  const [show, setShow] = useState(false);
  const s: Strength | null = meter && value ? passwordStrength(value, personal) : null;
  const tone = !s ? "" : s.score >= 3 ? "bg-accent" : s.score === 2 ? "bg-warning" : "bg-danger";
  const toneText = !s ? "" : s.score >= 3 ? "text-accent-soft-ink" : s.score === 2 ? "text-warning" : "text-danger";
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-[560] text-ink-2">
        {label}
      </label>
      <div className={boxCls(error, "pr-1.5")}>
        <input
          ref={ref}
          id={id}
          name={autoComplete === "new-password" ? "new-password" : "password"}
          type={show ? "text" : "password"}
          autoComplete={autoComplete}
          autoCapitalize="none"
          spellCheck={false}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={[s ? `${id}-strength` : "", error ? `${id}-err` : hint ? `${id}-hint` : ""].filter(Boolean).join(" ") || undefined}
          className={bare}
          {...rest}
        />
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          aria-label={show ? "Hide password" : "Show password"}
          aria-pressed={show}
          className="grid size-11 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-surface-2"
        >
          {show ? <EyeOff aria-hidden className="size-[19px]" strokeWidth={1.8} /> : <Eye aria-hidden className="size-[19px]" strokeWidth={1.8} />}
        </button>
      </div>
      {s && (
        <div id={`${id}-strength`} className="flex items-center gap-2.5" aria-live="polite">
          <div aria-hidden className="grid flex-1 grid-cols-4 gap-1">
            {[1, 2, 3, 4].map((i) => (
              <span key={i} className={cn("h-1 rounded-full transition-colors duration-200", i <= Math.max(1, s.score) ? tone : "bg-surface-3")} />
            ))}
          </div>
          <span className={cn("text-[13px] font-semibold", toneText)}>
            <span className="sr-only">Password strength: </span>
            {s.label}
          </span>
        </div>
      )}
      {error ? <Message id={id} error={error} /> : s?.advice ? <p className="text-[13px] leading-[18px] text-ink-3">{s.advice}</p> : <Message id={id} hint={hint} />}
    </div>
  );
});

/* ---------- Locked field (Google path: name + email) ---------- */

export function LockedField({ label, value, note }: { label: string; value: string; note?: string }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-[560] text-ink-2">
        {label}
      </label>
      <div className="flex h-[54px] items-center gap-2.5 rounded-md border-[1.5px] border-transparent bg-surface-2 px-4">
        <input id={id} readOnly value={value} aria-readonly="true" aria-describedby={note ? `${id}-note` : undefined} className={cn(bare, "cursor-default text-ink-2")} tabIndex={-1} />
        <Lock aria-label="Locked" className="size-4 shrink-0 text-ink-3" strokeWidth={1.8} />
      </div>
      {note && (
        <p id={`${id}-note`} className="text-[13px] leading-[18px] text-ink-3">
          {note}
        </p>
      )}
    </div>
  );
}
