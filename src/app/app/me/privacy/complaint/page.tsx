"use client";
import { sendToInbox } from "@/lib/supabase/client";
import { PROVIDERS } from "@/lib/company";
import { useState } from "react";
import { Globe2, MessageSquareWarning, Scale } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SelectField, TextArea } from "@/components/ui/Field";
import { Badge } from "@/components/ui/Badge";
import { toast } from "@/components/ui/Toast";
import { SubPage } from "@/components/account/SubPage";
import { fmtDay } from "@/components/account/format";
import { countryName } from "@/data";
import { actions, getState, setState, useStore, type PrivacyComplaint, type State } from "@/lib/store";
import { cn } from "@/lib/cn";

const selComplaints = (s: State) => s.complaints;
const selCountry = (s: State) => s.profile.country;
const DAY = 86_400_000;
const TOPICS = [
  "Which partners received my data",
  "Getting a copy of my data",
  "Correcting something wrong",
  "Deleting my data",
  "A consent I didn’t give",
  "Something else",
];

export default function ComplaintPage() {
  const complaints = useStore(selComplaints) ?? [];
  const country = useStore(selCountry) || "NG";
  const [topic, setTopic] = useState(TOPICS[0]!);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ng = country === "NG";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (text.trim().length < 10) {
      setError("Tell us a little more, in a sentence or two, so we can route it.");
      return;
    }
    setError(null);
    setBusy(true);
    void (async () => {
      const at = Date.now();
      const c: PrivacyComplaint = { id: `PC-${String(Math.floor(1000 + Math.random() * 9000))}`, at, topic, text: text.trim(), status: "received", dueAt: at + 30 * DAY };
      const ok = await sendToInbox("privacy-complaint", `[${topic}] ${c.text}`, { reference: c.id, email: getState().user?.email });
      if (!ok) {
        setBusy(false);
        setError("We couldn’t send that. Check your connection and try again.");
        return;
      }
      setState((s) => ({ ...s, complaints: [c, ...(s.complaints ?? [])] }));
      actions.notify({ kind: "system", title: `Complaint #${c.id} received`, body: `We’ll respond by ${fmtDay(c.dueAt, country)}.`, href: "/app/me/privacy/complaint" });
      setText("");
      setBusy(false);
      toast(`Complaint #${c.id} received`);
    })();
  };

  return (
    <SubPage back="/app/me/privacy" backLabel="Privacy & Data" title="Privacy complaint" subtitle="This goes straight to our data-protection contact, not general support. You get an ID, an owner and a due date.">
      <div className="space-y-6">
        {complaints.length > 0 && (
          <section aria-labelledby="yours" className="space-y-3">
            <h2 id="yours" className="px-1 text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-3">
              Your complaints
            </h2>
            {complaints.map((c) => (
              <Tracker key={c.id} c={c} country={country} />
            ))}
          </section>
        )}

        <form onSubmit={submit} className="space-y-4 rounded-lg bg-surface p-4 shadow-1 sm:p-5" noValidate>
          <div className="flex items-center gap-2.5">
            <MessageSquareWarning aria-hidden className="size-5 text-ink-3" strokeWidth={1.8} />
            <h2 className="text-[17px] font-semibold text-ink">{complaints.length ? "Raise another complaint" : "Raise a complaint"}</h2>
          </div>
          <SelectField label="What’s it about?" value={topic} onChange={(e) => setTopic(e.target.value)}>
            {TOPICS.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </SelectField>
          <TextArea
            label="What happened?"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="e.g. I want to know which partners received my data."
            error={error}
            hint="Don’t include passwords, codes or card numbers."
            maxLength={1000}
          />
          <Button type="submit" block loading={busy}>
            Send complaint
          </Button>
        </form>

        <div className="space-y-2 rounded-lg bg-surface-2 p-4">
          <p className="flex items-center gap-2 text-[15px] font-semibold text-ink">
            <Globe2 aria-hidden className="size-[18px] text-ink-3" strokeWidth={1.8} />
            Where your data goes
          </p>
          <p className="text-sm leading-5 text-ink-2">
            Your account is stored in the {PROVIDERS.database.where}. Our email and AI providers may process data outside {countryName(country)} under safeguards required by{" "}
            {ng ? "the Nigeria Data Protection Act 2023" : "your local data protection law"}.
          </p>
        </div>

        <p className="flex gap-2.5 px-1 text-[13px] leading-[18px] text-ink-3">
          <Scale aria-hidden className="size-4 shrink-0" strokeWidth={1.8} />
          <span>
            Not satisfied? You can also complain to {ng ? "the Nigeria Data Protection Commission (NDPC)" : "your national data protection authority"} or your local regulator.
          </span>
        </p>
      </div>
    </SubPage>
  );
}

function Tracker({ c, country }: { c: PrivacyComplaint; country: string }) {
  const assignedAt = c.at + 86_400_000;
  const [now] = useState(() => Date.now());
  const assigned = now >= assignedAt || c.status !== "received";
  const steps = [
    { label: "Received", when: fmtDay(c.at, country), done: true },
    { label: "Assigned to our data-protection contact", when: assigned ? fmtDay(assignedAt, country) : "within 1 working day", done: assigned },
    { label: "Response due", when: `by ${fmtDay(c.dueAt, country)}`, done: c.status === "resolved" },
  ];
  return (
    <article className="space-y-3 rounded-lg bg-surface p-4 shadow-1">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[15px] font-[650] text-ink tabular">Complaint #{c.id}</h3>
        <Badge tone={c.status === "resolved" ? "accent" : "warning"}>{c.status === "resolved" ? "Resolved" : assigned ? "In review" : "Received"}</Badge>
      </div>
      <p className="text-sm text-ink-2">
        <span className="text-ink-3">{c.topic} · </span>“{c.text}”
      </p>
      <ol className="space-y-2">
        {steps.map((s) => (
          <li key={s.label} className="flex items-center gap-2.5 text-sm">
            <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", s.done ? "bg-accent" : "bg-surface-2 shadow-[inset_0_0_0_2px_var(--pv-ink-3)]")} />
            <span className="flex-1 text-ink">
              {s.label}
              <span className="sr-only">{s.done ? " (done)" : " (pending)"}</span>
            </span>
            <span className="text-ink-3 tabular">{s.when}</span>
          </li>
        ))}
      </ol>
      <p className="text-[13px] leading-5 text-ink-3">Owner: our data-protection lead. We reply in the app within 30 days.</p>
    </article>
  );
}
