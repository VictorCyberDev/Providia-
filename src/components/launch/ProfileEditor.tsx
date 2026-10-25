"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { LANGUAGE_LEVELS, type LaunchFacts, type LaunchPrefs, type LanguageLevel, type WorkMode } from "@/domain/launch/types";
import { launchCall, statusText } from "./api";

/**
 * The facts a learner states for career matching. Every field has an explicit "not said" state, which is different from "none": leaving a
 * field alone never tells Providia something untrue about you, and Providia never fills it in for you. These facts are your own words;
 * they are not skill evidence and never become it.
 */
const MODES: Array<{ value: WorkMode; label: string }> = [
  { value: "on_site", label: "On-site" },
  { value: "hybrid", label: "Hybrid" },
  { value: "remote", label: "Remote" },
];
const tri = (v: boolean | null) => (v === null ? "" : v ? "yes" : "no");
const fromTri = (s: string): boolean | null => (s === "" ? null : s === "yes");

function parseLanguages(text: string): { ok: true; value: LaunchFacts["languages"] } | { ok: false; error: string } {
  const t = text.trim();
  if (!t) return { ok: true, value: null };
  const out: NonNullable<LaunchFacts["languages"]> = [];
  for (const part of t.split(",").map((p) => p.trim()).filter(Boolean)) {
    const [language, level] = part.split(":").map((x) => x.trim().toLowerCase());
    if (!language || !/^[a-z]{2,3}$/.test(language)) return { ok: false, error: `“${part}” is not a language code such as en or fr` };
    if (level && !(LANGUAGE_LEVELS as readonly string[]).includes(level)) return { ok: false, error: `“${level}” is not a level (${LANGUAGE_LEVELS.join(", ")})` };
    out.push({ language, ...(level ? { level: level as LanguageLevel } : {}) });
  }
  return { ok: true, value: out };
}

export function ProfileEditor({ facts, prefs, onSaved }: { facts: LaunchFacts; prefs: LaunchPrefs; onSaved: (p: { facts: LaunchFacts; prefs: LaunchPrefs }) => void }) {
  const [rtwMode, setRtwMode] = useState<"" | "list" | "none">(facts.rightToWork === null ? "" : facts.rightToWork.length ? "list" : "none");
  const [rtw, setRtw] = useState((facts.rightToWork ?? []).join(", "));
  const [langs, setLangs] = useState((facts.languages ?? []).map((l) => (l.level ? `${l.language}:${l.level}` : l.language)).join(", "));
  const [months, setMonths] = useState(facts.experienceMonths === null ? "" : String(facts.experienceMonths));
  const [degree, setDegree] = useState<string>(facts.completedDegree ?? "");
  const [relocate, setRelocate] = useState(tri(facts.willingToRelocate));
  const [modes, setModes] = useState<WorkMode[]>(prefs.workModes ?? []);
  const [paid, setPaid] = useState(tri(prefs.paidOnly));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setError(null);
    const codes = rtw.split(",").map((c) => c.trim().toUpperCase()).filter(Boolean);
    if (rtwMode === "list" && (!codes.length || !codes.every((c) => /^[A-Z]{2}$/.test(c)))) return setError("List two-letter country codes such as NG, GB.");
    const l = parseLanguages(langs);
    if (!l.ok) return setError(l.error);
    const exp = months.trim() === "" ? null : Number(months);
    if (exp !== null && (!Number.isInteger(exp) || exp < 0 || exp > 600)) return setError("Experience is a whole number of months, 0 to 600.");
    const next = {
      facts: { rightToWork: rtwMode === "" ? null : rtwMode === "none" ? [] : [...new Set(codes)], languages: l.value, experienceMonths: exp, completedDegree: (degree || null) as LaunchFacts["completedDegree"], willingToRelocate: fromTri(relocate) },
      prefs: { workModes: modes.length ? modes : null, paidOnly: paid === "" ? null : paid === "yes" ? true : false },
    };
    setBusy(true);
    const r = await launchCall("/api/launch/profile", { method: "PUT", body: { ...next.facts, ...next.prefs } });
    setBusy(false);
    if (!r.ok) return setError(statusText(r.status, r.data));
    onSaved(next);
    toast("Saved. Your results are updated.");
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <p className="text-[14px] leading-5 text-ink-3">Used only to check hard requirements and to compare with what you prefer. Anything you leave as “not said” stays unknown; Providia never guesses it.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Right to work" value={rtwMode} onChange={(e) => setRtwMode(e.target.value as typeof rtwMode)}>
          <option value="">Not said</option>
          <option value="list">I hold it in these countries</option>
          <option value="none">I don’t hold it anywhere yet</option>
        </SelectField>
        {rtwMode === "list" && <TextField label="Countries (codes)" value={rtw} onChange={(e) => setRtw(e.target.value)} placeholder="NG, GB" autoCapitalize="characters" />}
        <TextField label="Languages and levels" value={langs} onChange={(e) => setLangs(e.target.value)} placeholder="en:native, fr:basic" hint={`Codes with optional level (${LANGUAGE_LEVELS.join(", ")}). Blank means not said.`} />
        <TextField label="Work experience (months)" inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value)} placeholder="Not said" />
        <SelectField label="Highest degree completed" value={degree} onChange={(e) => setDegree(e.target.value)}>
          <option value="">Not said</option>
          <option value="none">None yet</option>
          <option value="secondary">Secondary school</option>
          <option value="undergraduate">Undergraduate degree</option>
          <option value="postgraduate">Postgraduate degree</option>
        </SelectField>
        <SelectField label="Willing to relocate" value={relocate} onChange={(e) => setRelocate(e.target.value)}>
          <option value="">Not said</option>
          <option value="yes">Yes</option>
          <option value="no">No</option>
        </SelectField>
        <SelectField label="Pay" value={paid} onChange={(e) => setPaid(e.target.value)}>
          <option value="">Not said</option>
          <option value="yes">Paid only</option>
          <option value="no">No preference</option>
        </SelectField>
      </div>
      <fieldset>
        <legend className="text-sm font-[560] text-ink-2">Preferred way of working</legend>
        <div className="mt-2 flex flex-wrap gap-3">
          {MODES.map((m) => (
            <label key={m.value} className="inline-flex items-center gap-2 text-[15px] text-ink">
              <input type="checkbox" className="size-4 accent-[var(--pv-accent)]" checked={modes.includes(m.value)} onChange={(e) => setModes(e.target.checked ? [...modes, m.value] : modes.filter((x) => x !== m.value))} />
              {m.label}
            </label>
          ))}
        </div>
      </fieldset>
      {error && <p role="alert" className="text-[14px] text-danger">{error}</p>}
      <Button type="submit" size="md" loading={busy}>Save</Button>
    </form>
  );
}
