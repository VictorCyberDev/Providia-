import type { Metadata } from "next";
import { MailX, MailCheck } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { SystemPage } from "@/components/system/SystemPage";
import { validUnsubscribe, type EmailKind } from "@/lib/reminders";

export const metadata: Metadata = { title: "Unsubscribe" };
export const dynamic = "force-dynamic";

const NAMES: Record<EmailKind, string> = { reminders: "deadline reminder emails", digest: "the weekly digest", lifecycle: "lifecycle messages" };

/** Signed email unsubscribe confirmation. One tap to confirm so link scanners cannot unsubscribe people. */
export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const settings = <Button href="/app/me/notifications" variant="text" block>Email settings</Button>;

  if (q.done === "reminders" || q.done === "digest" || q.done === "lifecycle") {
    return (
      <SystemPage icon={<MailCheck strokeWidth={1.8} />} title="You’re unsubscribed" body={`We won’t send ${NAMES[q.done]} any more. You can turn them back on any time in your settings.`} actions={<><Button href="/app" block>Open Providia</Button>{settings}</>} />
    );
  }

  const u = q.u ?? "";
  const k = q.k ?? "";
  const t = q.t ?? "";
  if (q.error || !validUnsubscribe(u, k, t)) {
    return <SystemPage tone="warn" icon={<MailX strokeWidth={1.8} />} title="This unsubscribe link didn’t work" body="It may be incomplete. You can turn emails off yourself in your notification settings." actions={<Button href="/app/me/notifications" block>Email settings</Button>} />;
  }

  const body = k === "reminders" ? "You’ll still see deadlines inside the app." : k === "digest" ? "You can still browse new matches in the app." : "Your account remains active and transactional security or payment messages are unaffected.";
  return (
    <SystemPage icon={<MailX strokeWidth={1.8} />} title={`Stop ${NAMES[k]}?`} body={body} actions={
      <form method="post" action="/api/unsubscribe" className="grid gap-2">
        <input type="hidden" name="u" value={u} /><input type="hidden" name="k" value={k} /><input type="hidden" name="t" value={t} />
        <Button type="submit" block>Unsubscribe</Button>{settings}
      </form>
    } />
  );
}
