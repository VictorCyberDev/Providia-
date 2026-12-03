// Pure local reconciliation for one synthetic institutional scope. No I/O, network or storage.
// All amounts are integer minor units in one currency. No person- or cohort-member identifiers.
export function assessPilot({ scope, ledger, delivery, activation }) {
  const uint = (n) => Number.isSafeInteger(n) && n >= 0;
  const check = (ok, msg) => { if (!ok) throw new TypeError(msg); };
  check(scope && typeof scope.id === "string" && /^[A-Z0-9_-]+$/.test(scope.id), "Invalid internal scope");
  check(/^[A-Z]{3}$/.test(scope.currency), "Invalid currency");
  check(uint(scope.signedAmount) && scope.signedAmount > 0, "A signed amount is required");
  check(uint(scope.depositTarget) && scope.depositTarget <= scope.signedAmount, "Invalid deposit target");
  const seen = new Set(), receipts = new Map(), refunds = new Map();
  let settled = 0, reversed = 0;
  for (const entry of ledger) {
    check(entry.scopeId === scope.id && entry.currency === scope.currency, "Scope/currency mismatch");
    check(typeof entry.entryId === "string" && entry.entryId.length > 0 && !seen.has(entry.entryId), "Duplicate or missing ledger entry id");
    seen.add(entry.entryId);
    check(uint(entry.amount) && entry.amount > 0 && ["settled", "pending", "failed"].includes(entry.status) && ["receipt", "refund"].includes(entry.kind), "Invalid ledger row");
    if (entry.status !== "settled") continue;
    if (entry.kind === "receipt") { receipts.set(entry.entryId, entry.amount); settled += entry.amount; }
    else {
      check(typeof entry.receiptId === "string" && entry.receiptId.length > 0, "Refund requires a receipt reference");
      refunds.set(entry.receiptId, (refunds.get(entry.receiptId) ?? 0) + entry.amount);
      reversed += entry.amount;
    }
    check(uint(settled) && uint(reversed), "Money exceeds integer precision");
  }
  for (const [id, amount] of refunds) check(receipts.has(id) && amount <= receipts.get(id), "Refund exceeds a settled receipt or receipt is absent");
  const netCash = settled - reversed;
  const paymentStage = netCash >= scope.signedAmount ? "fully-paid"
    : netCash === 0 ? "unpaid"
      : scope.depositTarget > 0 && netCash >= scope.depositTarget ? "deposit-collected" : "partial";
  const validDelivery = delivery && [delivery.minutes, delivery.hourValue, delivery.outlays, delivery.reserve].every(uint);
  const labor = validDelivery ? Math.ceil(delivery.minutes * delivery.hourValue / 60) : null;
  check(labor === null || (uint(delivery.minutes * delivery.hourValue) && uint(labor + delivery.outlays + delivery.reserve)), "Cost exceeds integer precision");
  const modeledContribution = labor === null ? null : scope.signedAmount - labor - delivery.outlays - delivery.reserve;
  const economics = modeledContribution === null ? "unknown"
    : BigInt(modeledContribution) * 100n >= BigInt(scope.signedAmount) * 30n ? "at-or-above-model-floor" : "below-model-floor";
  // Whole-cohort only. No collection or join: figures must come from a validated
  // aggregate readout for one external cohort/window, with consent at both events.
  // Fail closed when the scope changes, the window is not mature, or safety review found differencing risk.
  let report = { status: "unavailable" };
  if (activation?.consentValidated && activation.windowMature && activation.cohortMatched &&
      uint(activation.eligibleSessions) && uint(activation.verifiedSaveSessions) &&
      activation.verifiedSaveSessions <= activation.eligibleSessions) {
    const { eligibleSessions, verifiedSaveSessions } = activation;
    report = activation.safeToRelease !== true || Math.min(verifiedSaveSessions, eligibleSessions - verifiedSaveSessions) < 5
      ? { status: "suppressed" }
      : { status: "reportable", eligibleSessions, verifiedSaveSessions };
  }
  // No automated launch decision. Real human inbox, approved contract, privacy
  // gate and delivery capacity still require independent verification.
  return { currency: scope.currency, settled, reversed, netCash, paymentStage, modeledContribution, economics, report };
}
