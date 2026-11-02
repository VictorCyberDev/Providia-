"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { authHeader } from "@/lib/supabase/client";
import { useAdmin } from "@/lib/adminApi";
import { LoadState, PageHead, Table } from "./parts";
import { Panel } from "./Panel";

type Row = {
  id: number;
  partner_kind: string;
  partner_id: string;
  payment_reference: string;
  amount_minor: number;
  currency: string;
  rate_bps: number;
  state: string;
  payout_reference: string | null;
  paid_at: string | null;
  paid_by: string | null;
  created_at: string;
  updated_at: string;
};

async function send(body: unknown): Promise<{ ok: boolean; json: Record<string, unknown> | null }> {
  const res = await fetch("/api/admin/commissions", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await authHeader()) },
    body: JSON.stringify(body),
  }).catch(() => null);
  return { ok: Boolean(res?.ok), json: (await res?.json().catch(() => null)) as Record<string, unknown> | null };
}

const message = (ok: boolean, success: string, reason?: unknown) =>
  toast(ok ? success : `Didn’t work${reason ? `: ${String(reason).replace(/[-_]/g, " ")}` : ""}.`, ok ? undefined : { tone: "error" });

export function CommissionsClosureAdmin() {
  const { data, state, reload } = useAdmin<{ rows: Row[]; totals: Record<string, number> }>("/api/admin/commissions");
  const [refs, setRefs] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | null>(null);

  const approve = async (id: number) => {
    setBusy(id);
    const r = await send({ id, to: "approved" });
    message(r.ok, "Commission approved.", r.json?.reason);
    setBusy(null);
    if (r.ok) reload();
  };

  const markPaid = async (id: number) => {
    const payoutReference = (refs[id] ?? "").trim();
    if (payoutReference.length < 6) {
      toast("Enter the payout provider/reference before marking this commission paid.", { tone: "error" });
      return;
    }
    setBusy(id);
    const r = await send({ id, to: "paid", payoutReference });
    message(r.ok, "Commission marked paid with settlement evidence.", r.json?.reason);
    setBusy(null);
    if (r.ok) {
      setRefs((old) => ({ ...old, [id]: "" }));
      reload();
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHead title="Commissions" sub="Created only from verified, unrefunded payments. Approval is separate from settlement; a paid row must carry an external payout reference so the ledger is auditable." />
      <LoadState state={state} />
      {data && (
        <>
          <Panel title="Totals (not reversed)">
            <p className="text-[14px]">{Object.keys(data.totals).length ? Object.entries(data.totals).map(([k, v]) => `${k.replace(":", " ")} ${(v / 100).toLocaleString("en-GB")}`).join(" · ") : "None yet."}</p>
          </Panel>
          <Table
            title="Ledger"
            rowKey={(r) => String(r.id)}
            rows={data.rows}
            empty="No commissions yet. Creator and ambassador commissions are created only after a verified, unrefunded buyer payment and an explicit commission rate."
            cols={[
              { label: "Partner", cell: (r) => `${r.partner_kind} ${r.partner_id.slice(0, 8)}` },
              { label: "Payment", cell: (r) => <code className="text-[12px]">{r.payment_reference}</code> },
              { label: "Amount", cell: (r) => `${r.currency} ${(r.amount_minor / 100).toLocaleString("en-GB")} (${r.rate_bps / 100}%)` },
              { label: "State", cell: (r) => <Badge>{r.state}</Badge> },
              { label: "Settlement", cell: (r) => r.payout_reference ? <span className="text-[12px]"><code>{r.payout_reference}</code>{r.paid_at ? <span className="block text-ink-3">{new Date(r.paid_at).toLocaleString("en-GB")}</span> : null}</span> : <span className="text-ink-3">—</span> },
              {
                label: "Action",
                cell: (r) => r.state === "held" ? (
                  <Button size="sm" variant="secondary" disabled={busy === r.id} onClick={() => void approve(r.id)}>Approve</Button>
                ) : r.state === "approved" ? (
                  <div className="min-w-[220px] space-y-2">
                    <TextField label="Payout reference" value={refs[r.id] ?? ""} onChange={(e) => setRefs((old) => ({ ...old, [r.id]: e.target.value }))} />
                    <Button size="sm" variant="secondary" disabled={busy === r.id || (refs[r.id] ?? "").trim().length < 6} onClick={() => void markPaid(r.id)}>Mark paid</Button>
                  </div>
                ) : null,
              },
            ]}
          />
        </>
      )}
    </div>
  );
}
