type Settlement = { ok: boolean; reason?: string };

type SettlementHandlers = {
  confirm: (reference: string) => Promise<Settlement>;
  refund: (reference: string) => Promise<Settlement>;
};

const retryable = new Set([
  "unverified", "read-failed", "record-failed", "apply-failed", "refund-failed",
  "pending", "ongoing", "processing", "queued",
]);

const object = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null;

type Decision = "acknowledge" | "retry" | "bad-event";

/** Call only after verifying the original Paystack body signature. No network or credentials in the policy. */
export async function settleSignedEvent(payload: unknown, go: SettlementHandlers): Promise<Decision> {
  const event = object(payload);
  if (!event || typeof event.event !== "string") return "bad-event";
  if (event.event !== "charge.success" && event.event !== "refund.processed") return "acknowledge";

  const data = object(event.data);
  const reference = event.event === "charge.success"
    ? data?.reference
    : data?.transaction_reference ?? object(data?.transaction)?.reference;
  // A shared Paystack account may produce signed events for a different product.
  // Don't create a retry storm for an absent or unsupported reference.
  if (typeof reference !== "string" || !reference) return "acknowledge";

  try {
    const result = await (event.event === "charge.success" ? go.confirm(reference) : go.refund(reference));
    return !result.ok && (!result.reason || retryable.has(result.reason)) ? "retry" : "acknowledge";
  } catch {
    return "retry";
  }
}
