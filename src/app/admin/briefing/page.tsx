import type { Metadata } from "next";
import Link from "next/link";
import { Panel } from "@/components/admin/Panel";
import { SectionsNotice } from "@/components/admin/control-room/ControlRoomSections";
import { buildBriefing } from "@/lib/briefing/server";
import { adminAccess } from "@/lib/control-room/server";
import type { BriefingItem } from "@/domain/briefing/compile";

export const metadata: Metadata = { title: "Briefing" };
export const dynamic = "force-dynamic";

function Items({ items, empty }: { items: BriefingItem[]; empty: string }) {
  if (!items.length) return <p className="text-[14px] text-ink-3">{empty}</p>;
  return (
    <ul className="flex flex-col divide-y divide-line">
      {items.map((x) => (
        <li key={x.key} className="py-3">
          <p className="text-[15px] font-semibold text-ink">{x.title}</p>
          <p className="text-[14px] text-ink-3">{x.detail}</p>
          <Link href={x.href} className="inline-flex min-h-11 items-center text-[14px] font-semibold text-accent-soft-ink underline">{x.action}</Link>
        </li>
      ))}
    </ul>
  );
}

/** What needs you, and what people are doing. The same content as the morning email, capped so it stays short. */
export default async function BriefingPage() {
  const access = await adminAccess();
  const b = access.status === "ok" ? await buildBriefing() : null;
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-[28px] font-[720] leading-[34px] tracking-[-0.03em] text-ink">Briefing</h1>
        <p className="mt-1 text-[15px] text-ink-3">Only what needs a decision, what is broken, and what people did. Everything else stays in its own page.</p>
      </header>
      {!b && access.status !== "ok" && <SectionsNotice kind={access.status} />}
      {b && <>
      <Panel id="urgent" title="Needs you now" meta="Critical problems. These are also emailed once per day per problem when email is switched on.">
        <Items items={b.urgent} empty="Nothing is critical right now." />
        {b.urgentMore > 0 && <p className="text-[13px] text-ink-3">+{b.urgentMore} more in the control room.</p>}
      </Panel>
      <Panel id="today" title="Today" meta="Decisions waiting for you and things to watch.">
        <Items items={b.daily} empty="Nothing needs your decision today." />
        {b.dailyMore > 0 && <p className="text-[13px] text-ink-3">+{b.dailyMore} more in the admin.</p>}
      </Panel>
      {b.usage && (
        <Panel id="usage" title={`What people did (last ${b.usage.days} days)`} meta="Visitor-days: one person visiting on one day counts once. Groups smaller than 5 are hidden.">
          <div className="grid gap-6 md:grid-cols-2">
            <table className="w-full text-left text-[14px]">
              <caption className="mb-2 text-left text-[13px] font-semibold text-ink-3">Most visited pages</caption>
              <thead><tr><th scope="col" className="py-1">Page</th><th scope="col" className="py-1 text-right">Visitor-days</th></tr></thead>
              <tbody>{b.usage.pages.length ? b.usage.pages.map((p) => <tr key={p.path}><th scope="row" className="break-all py-1 font-normal">{p.path}</th><td className="tabular py-1 text-right">{p.visitorDays}</td></tr>) : <tr><td colSpan={2} className="py-1 text-ink-3">Not enough traffic to report.</td></tr>}</tbody>
            </table>
            <table className="w-full text-left text-[14px]">
              <caption className="mb-2 text-left text-[13px] font-semibold text-ink-3">Most used actions</caption>
              <thead><tr><th scope="col" className="py-1">Action</th><th scope="col" className="py-1 text-right">Visitor-days</th></tr></thead>
              <tbody>{b.usage.events.length ? b.usage.events.map((p) => <tr key={p.event}><th scope="row" className="py-1 font-normal">{p.event.replaceAll("_", " ")}</th><td className="tabular py-1 text-right">{p.visitorDays}</td></tr>) : <tr><td colSpan={2} className="py-1 text-ink-3">Not enough activity to report.</td></tr>}</tbody>
            </table>
          </div>
          {b.usage.hidden > 0 && <p className="text-[13px] text-ink-3">{b.usage.hidden} smaller groups are hidden to protect privacy.</p>}
        </Panel>
      )}
      {b.notAvailable.length > 0 && <p className="rounded-md bg-surface-2 px-4 py-3 text-[14px] text-ink-3">Could not be read right now: {b.notAvailable.join(", ")}.</p>}
      </>}
    </div>
  );
}
