// Offline preview only. No networking, sending or persistent storage.
const CHANNELS = new Set(["whatsapp", "linkedin"]);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const MINUTE = 60e3;
const HOUR = 60 * MINUTE;
const exactDate = (s) => typeof s === "string" && DATE.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const instant = (s) => typeof s === "string" && ISO.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString() === s;
const cleanLine = (s, max) => typeof s === "string" && s.length >= 8 && s.length <= max && s.trim() === s && !/[\r\n@<>\u0000-\u001f\u202a-\u202e\u2066-\u2069]|https?:|www\./iu.test(s);
const fail = (reason) => ({ state: "held", reason, text: null });

// The caller supplies a real editor-reviewed snapshot; this gate cannot authenticate sources or authorization.
function editionHandoff(input) {
  if (!input || !instant(input.asOf) || !exactDate(input.editionDate) || !CHANNELS.has(input.channel)) return fail("invalid_inputs");
  const now = Date.parse(input.asOf);
  if (input.editionDate !== input.asOf.slice(0, 10)) return fail("not_current_utc_edition");
  const url = "https://providia.app/today/" + input.editionDate;
  if (input.origin !== "published" || input.publicCheck?.status !== 200 || input.publicCheck?.finalUrl !== url || input.publicCheck?.canonical !== url || !instant(input.publicCheck?.at) || Date.parse(input.publicCheck.at) > now || now - Date.parse(input.publicCheck.at) > 30 * MINUTE) return fail("unconfirmed_public_route");
  if (input.noNews === true) return fail("no_news_allow_skip");
  if (input.noNews !== false || input.review !== "approved_copy" || !input.item || !cleanLine(input.item.title, 100) || !cleanLine(input.item.action, 150)) return fail("needs_copy_review");
  const e = input.item;
  if (!["source_change","closing_window","newly_checked"].includes(e.kind) || !instant(e.recheckedAt) || Date.parse(e.recheckedAt) > now || now - Date.parse(e.recheckedAt) > 2 * HOUR) return fail("stale_or_unscoped_evidence");
  if (e.kind === "closing_window" && (!instant(e.firstMandatoryCutoff) || Date.parse(e.firstMandatoryCutoff) <= now)) return fail("unknown_or_past_first_cutoff");
  const key = input.editionDate + "/" + input.channel;
  const text = ["Providia Today | " + input.editionDate, e.title, e.action, "Read the dated edition: " + url, "Check the organiser’s official instructions before taking action."].join("\n\n");
  const recent = input.priorHandoffs;
  if (!Array.isArray(recent)) return fail("missing_handoff_history");
  if (recent.some((x) => x?.key === key && x.text !== text)) return fail("changed_after_preview_needs_review");
  if (recent.some((x) => x?.key === key)) return fail("already_previewed");
  return { state: "draft_only", text, receipt: { key, text } };
}
export { editionHandoff };
