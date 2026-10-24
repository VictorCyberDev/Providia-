"use client";
import { useState } from "react";
import { FileDown, Plus, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { TextArea, TextField } from "@/components/ui/Field";
import { toast } from "@/components/ui/Toast";
import { VoiceButton, appendSpoken } from "@/components/ui/VoiceButton";
import { SectionLabel, SubHeader } from "@/components/workspace/ui";
import { countryName } from "@/data";
import { AI_ON } from "@/lib/config";
import { COACH_ERRORS, cvPolish } from "@/lib/aiCoach";
import { setState, useHydrated, useStore, type CvDoc, type CvRole, type State } from "@/lib/store";
import { CoachUpsell, usePlus } from "./shared";
import { track } from "@/lib/analytics";

const selCv = (s: State) => s.cv;
const selUser = (s: State) => s.user;
const selProfile = (s: State) => s.profile;
const id = () => Math.random().toString(36).slice(2, 10);
const lines = (s: string) => s.split(/\n|;\s*/).map((x) => x.trim()).filter(Boolean);

function starter(s: State): CvDoc {
  const p = s.profile;
  const cgpa = p.cgpa ? `CGPA ${p.cgpa.value.toFixed(2)} / ${p.cgpa.scale}.0` : "";
  return {
    name: s.user?.fullName ?? "",
    email: s.user?.email ?? "",
    phone: p.phone ?? "",
    location: p.country ? countryName(p.country) : "",
    summary: "",
    education: p.institution || p.course ? [{ id: id(), school: p.institution, course: p.course, dates: p.yearOfStudy, detail: cgpa }] : [],
    roles: [],
    awards: "",
    skills: "",
    languages: "",
    updatedAt: Date.now(),
  };
}

const patchCv = (fn: (cv: CvDoc) => CvDoc) => setState((s) => ({ ...s, cv: { ...fn(s.cv ?? starter(s)), updatedAt: Date.now() } }));

/** A one-page scholarship CV: filled from the profile, roles turned into strong bullet points by AI, printed to PDF. */
export function CvBuilder() {
  const hydrated = useHydrated();
  const saved = useStore(selCv);
  const user = useStore(selUser);
  const profile = useStore(selProfile);
  const plus = usePlus();
  const [upsell, setUpsell] = useState(false);
  if (!hydrated) return null;
  const cv = saved ?? starter({ user, profile } as State);
  const set = <K extends keyof CvDoc>(k: K, v: CvDoc[K]) => patchCv((c) => ({ ...c, [k]: v }));

  const exportPdf = () => {
    track("cv_download");
    document.body.classList.add("pv-print-letter");
    const done = () => {
      document.body.classList.remove("pv-print-letter");
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    window.print();
    setTimeout(done, 1000);
  };

  return (
    <div className="mx-auto max-w-xl">
      <SubHeader title="CV builder" subtitle="One page, the way panels like it" back="/app/me" />
      <div className="flex flex-col gap-6">
        <section className="flex flex-col gap-3" aria-labelledby="cv-you">
          <SectionLabel id="cv-you">You</SectionLabel>
          <TextField label="Full name" value={cv.name} onChange={(e) => set("name", e.target.value)} />
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="Email" type="email" value={cv.email} onChange={(e) => set("email", e.target.value)} />
            <TextField label="Phone" value={cv.phone} onChange={(e) => set("phone", e.target.value)} />
          </div>
          <TextField label="City, country" value={cv.location} onChange={(e) => set("location", e.target.value)} />
          <TextArea label="Profile (2 or 3 lines)" value={cv.summary} onChange={(e) => set("summary", e.target.value)} rows={3} placeholder="Who you are, what you’re studying, and what you want to do with it." />
        </section>

        <section className="flex flex-col gap-3" aria-labelledby="cv-edu">
          <SectionLabel id="cv-edu">Education</SectionLabel>
          {cv.education.map((e, i) => (
            <div key={e.id} className="flex flex-col gap-3 rounded-lg bg-surface p-4 shadow-1">
              <TextField label="School or university" value={e.school} onChange={(ev) => set("education", cv.education.map((x, j) => (j === i ? { ...x, school: ev.target.value } : x)))} />
              <div className="grid gap-3 sm:grid-cols-2">
                <TextField label="Course or qualification" value={e.course} onChange={(ev) => set("education", cv.education.map((x, j) => (j === i ? { ...x, course: ev.target.value } : x)))} />
                <TextField label="Dates" value={e.dates} placeholder="2022 – 2026" onChange={(ev) => set("education", cv.education.map((x, j) => (j === i ? { ...x, dates: ev.target.value } : x)))} />
              </div>
              <TextField label="Results or highlights" value={e.detail} placeholder="CGPA 4.52 / 5.0 · Best graduating student, Physics" onChange={(ev) => set("education", cv.education.map((x, j) => (j === i ? { ...x, detail: ev.target.value } : x)))} />
              <Button size="sm" variant="text" icon={<Trash2 />} className="self-start" onClick={() => set("education", cv.education.filter((_, j) => j !== i))}>
                Remove
              </Button>
            </div>
          ))}
          <Button variant="secondary" icon={<Plus />} onClick={() => set("education", [...cv.education, { id: id(), school: "", course: "", dates: "", detail: "" }])}>
            Add education
          </Button>
        </section>

        <section className="flex flex-col gap-3" aria-labelledby="cv-exp">
          <SectionLabel id="cv-exp">Experience, leadership and volunteering</SectionLabel>
          <p className="-mt-1 px-1 text-[14px] leading-5 text-ink-3">
            Describe each role in your own words (or speak it). AI turns your notes into clear bullet points, keeping your facts and adding none.
            {AI_ON && !plus ? " Free: AI bullets for 1 role a month." : ""}
          </p>
          {cv.roles.map((r, i) => (
            <RoleCard key={r.id} role={r} onChange={(nr) => set("roles", cv.roles.map((x, j) => (j === i ? nr : x)))} onRemove={() => set("roles", cv.roles.filter((_, j) => j !== i))} onUpsell={() => setUpsell(true)} />
          ))}
          {upsell && <CoachUpsell title="You’ve used this month’s free AI bullets" body="You can still write bullets yourself. Plus polishes every role, every time, and removes the monthly limit on letters, interview practice and statement checks." />}
          <Button variant="secondary" icon={<Plus />} onClick={() => set("roles", [...cv.roles, { id: id(), role: "", org: "", dates: "", notes: "", bullets: [] }])}>
            Add a role
          </Button>
        </section>

        <section className="flex flex-col gap-3" aria-labelledby="cv-more">
          <SectionLabel id="cv-more">Awards, skills and languages</SectionLabel>
          <TextArea label="Awards and achievements (one per line)" value={cv.awards} onChange={(e) => set("awards", e.target.value)} rows={3} />
          <TextField label="Skills" value={cv.skills} placeholder="Python, MATLAB, public speaking" onChange={(e) => set("skills", e.target.value)} />
          <TextField label="Languages" value={cv.languages} placeholder="English (fluent), Yoruba (native)" onChange={(e) => set("languages", e.target.value)} />
        </section>

        <div className="sticky bottom-4 z-10">
          <Button block icon={<FileDown />} onClick={exportPdf} disabled={!cv.name.trim()}>
            Download PDF
          </Button>
        </div>
        <p className="-mt-3 px-1 text-center text-[13px] leading-5 text-ink-3">Saved automatically to your account.</p>
      </div>

      <div id="pv-letter-print" className="hidden print:block">
        <CvPaper cv={cv} />
      </div>
    </div>
  );
}

function RoleCard({ role, onChange, onRemove, onUpsell }: { role: CvRole; onChange: (r: CvRole) => void; onRemove: () => void; onUpsell: () => void }) {
  const [busy, setBusy] = useState(false);
  const polish = async () => {
    setBusy(true);
    const r = await cvPolish(`cv_${role.id}`, role.role, role.org, role.notes);
    setBusy(false);
    if (!r.ok) return r.reason === "free-feature" ? onUpsell() : toast(COACH_ERRORS[r.reason] ?? COACH_ERRORS.busy!, { tone: "error" });
    track("cv_polish");
    if (r.data.bullets.length) onChange({ ...role, bullets: r.data.bullets });
  };
  return (
    <div className="flex flex-col gap-3 rounded-lg bg-surface p-4 shadow-1">
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="Role" value={role.role} placeholder="President" onChange={(e) => onChange({ ...role, role: e.target.value })} />
        <TextField label="Organisation" value={role.org} placeholder="Physics Students’ Association" onChange={(e) => onChange({ ...role, org: e.target.value })} />
      </div>
      <TextField label="Dates" value={role.dates} placeholder="Sep 2024 – present" onChange={(e) => onChange({ ...role, dates: e.target.value })} />
      <div className="relative">
        <TextArea label="What you did (rough notes)" value={role.notes} onChange={(e) => onChange({ ...role, notes: e.target.value })} rows={3} className="pr-14" placeholder="Led 12 volunteers, ran a weekly tutoring club for 40 SS3 students, pass rate went up…" />
        <div className="absolute bottom-2.5 right-2.5">
          <VoiceButton label="Speak your notes" onText={(t) => onChange({ ...role, notes: appendSpoken(role.notes, t) })} />
        </div>
      </div>
      {AI_ON && (
        <Button size="md" variant="soft" icon={<Sparkles />} loading={busy} disabled={role.notes.trim().length < 10} onClick={() => void polish()}>
          {role.bullets.length ? "Redo bullet points" : "Turn into bullet points"}
        </Button>
      )}
      <TextArea
        label="Bullet points (one per line)"
        value={role.bullets.join("\n")}
        onChange={(e) => onChange({ ...role, bullets: e.target.value.split("\n") })}
        rows={Math.max(3, role.bullets.length + 1)}
      />
      <Button size="sm" variant="text" icon={<Trash2 />} className="self-start" onClick={onRemove}>
        Remove role
      </Button>
    </div>
  );
}

function H({ children }: { children: string }) {
  return <h2 className="mb-1.5 mt-5 border-b border-black pb-0.5 text-[11pt] font-bold uppercase tracking-[0.08em]">{children}</h2>;
}

function CvPaper({ cv }: { cv: CvDoc }) {
  const contact = [cv.email, cv.phone, cv.location].filter(Boolean).join(" · ");
  return (
    <article className="font-sans text-[10.5pt] leading-[1.4] text-black">
      <h1 className="text-center text-[20pt] font-bold">{cv.name}</h1>
      {contact && <p className="mt-0.5 text-center text-[10pt]">{contact}</p>}
      {cv.summary && <p className="mt-3">{cv.summary}</p>}
      {cv.education.length > 0 && (
        <>
          <H>Education</H>
          {cv.education.map((e) => (
            <div key={e.id} className="mb-1.5">
              <p className="flex justify-between gap-4 font-semibold">
                <span>{e.school}</span>
                <span className="font-normal">{e.dates}</span>
              </p>
              {e.course && <p>{e.course}</p>}
              {e.detail && <p>{e.detail}</p>}
            </div>
          ))}
        </>
      )}
      {cv.roles.length > 0 && (
        <>
          <H>Experience and leadership</H>
          {cv.roles.map((r) => (
            <div key={r.id} className="mb-2">
              <p className="flex justify-between gap-4">
                <span>
                  <b>{r.role}</b>
                  {r.org ? `, ${r.org}` : ""}
                </span>
                <span>{r.dates}</span>
              </p>
              <ul className="list-disc pl-5">
                {r.bullets.filter((b) => b.trim()).map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </div>
          ))}
        </>
      )}
      {lines(cv.awards).length > 0 && (
        <>
          <H>Awards and achievements</H>
          <ul className="list-disc pl-5">
            {lines(cv.awards).map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </>
      )}
      {(cv.skills || cv.languages) && (
        <>
          <H>Skills and languages</H>
          {cv.skills && (
            <p>
              <b>Skills:</b> {cv.skills}
            </p>
          )}
          {cv.languages && (
            <p>
              <b>Languages:</b> {cv.languages}
            </p>
          )}
        </>
      )}
    </article>
  );
}
