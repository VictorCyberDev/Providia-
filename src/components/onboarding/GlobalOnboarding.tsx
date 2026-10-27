"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronLeft, Globe2 } from "lucide-react";
import { AuthPage } from "@/components/auth/AuthPage";
import { Button } from "@/components/ui/Button";
import { EDUCATION_SYSTEMS, qualificationsForSystem } from "@/domain/localization/education";
import { BROWSE_COUNTRIES } from "@/components/web/countries";
import { countryName } from "@/data";
import { cn } from "@/lib/cn";
import { haptic } from "@/lib/haptics";
import { setState, useStore, type Level, type Profile, type State } from "@/lib/store";
import { track } from "@/lib/analytics";

interface GlobalProfileFields {
  educationSystemId?: string;
  qualificationId?: string;
  citizenships?: string[];
  legalResidences?: string[];
  interfaceLocale?: string;
  displayCurrency?: string;
  fundingPreference?: "any" | "partial" | "full";
}

type GlobalProfile = Profile & GlobalProfileFields;
type Stage = "level" | "education-system" | "qualification" | "study-country" | "field" | "destinations" | "funding" | "done";

const STAGES: Stage[] = ["level", "education-system", "qualification", "study-country", "field", "destinations", "funding", "done"];
const LEVELS: Array<{ value: Level; label: string; sub: string }> = [
  { value: "secondary", label: "Secondary school", sub: "School-leaving or pre-university study" },
  { value: "undergraduate", label: "Undergraduate", sub: "University, college or equivalent" },
  { value: "postgraduate", label: "Postgraduate", sub: "Master’s, doctoral or advanced study" },
];

const systemOrder = [
  "international-baccalaureate",
  "cambridge",
  "university",
  "india-cbse",
  "india-isc",
  "us-secondary",
  "uk-england-wales-ni",
  "uk-scotland",
  "ng-secondary",
];

function updateProfile(patch: Partial<GlobalProfile>) {
  setState((state) => ({ ...state, profile: { ...state.profile, ...patch } as GlobalProfile }));
}

const selUser = (state: State) => state.user;
const selProfile = (state: State) => state.profile;

export function GlobalOnboarding() {
  const router = useRouter();
  const user = useStore(selUser);
  const baseProfile = useStore(selProfile);
  const profile = baseProfile as GlobalProfile;
  const [stage, setStage] = useState<Stage>(() => STAGES[Math.min(baseProfile.onboardingStep || 0, STAGES.length - 1)] ?? "level");

  useEffect(() => {
    if (!user) router.replace("/login?next=/onboarding");
  }, [router, user]);

  const index = STAGES.indexOf(stage);
  const next = () => {
    const nextIndex = Math.min(index + 1, STAGES.length - 1);
    updateProfile({ onboardingStep: nextIndex });
    setStage(STAGES[nextIndex]!);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "auto" });
  };
  const back = () => {
    const previous = Math.max(0, index - 1);
    updateProfile({ onboardingStep: previous });
    setStage(STAGES[previous]!);
  };
  const skip = () => next();
  const finish = () => {
    updateProfile({ onboarded: true, onboardingStep: STAGES.length - 1 });
    track("onboarding_done");
    haptic("success");
    router.push("/app");
  };

  if (!user) return null;

  const shared = {
    back: index > 0 ? back : false,
    progress: Math.min(1, (index + 1) / (STAGES.length - 1)),
    topRight: stage !== "done" && stage !== "level" ? (
      <button type="button" onClick={skip} className="min-h-11 rounded-full px-3 text-[15px] font-semibold text-ink-3 hover:bg-surface-2 hover:text-ink">Later</button>
    ) : undefined,
  } as const;

  if (stage === "level") return <LevelStage value={profile.level} onSave={(level) => { updateProfile({ level }); track("onboarding_level_set"); next(); }} />;
  if (stage === "education-system") return <EducationSystemStage profile={profile} frame={shared} onNext={next} />;
  if (stage === "qualification") return <QualificationStage profile={profile} frame={shared} onNext={next} />;
  if (stage === "study-country") return <StudyCountryStage profile={profile} frame={shared} onNext={next} />;
  if (stage === "field") return <FieldStage profile={profile} frame={shared} onNext={next} />;
  if (stage === "destinations") return <DestinationStage profile={profile} frame={shared} onNext={next} />;
  if (stage === "funding") return <FundingStage profile={profile} frame={shared} onNext={next} />;

  return (
    <AuthPage back={false} title="Your context is ready" subtitle="Providia can now start with what you told us, then ask for one more detail only when an opportunity needs it." footer={<Button block onClick={finish}>See my matches</Button>}>
      <div className="rounded-[28px] border border-line bg-surface p-5">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-content-center rounded-[16px] bg-accent-soft text-accent-soft-ink"><Check aria-hidden className="size-5" /></span>
          <div><p className="font-bold text-ink">Worldwide first, personal when useful</p><p className="mt-1 text-[14px] leading-6 text-ink-2">Citizenship and residence were not guessed or collected upfront. Providia can ask later when eligibility actually depends on them.</p></div>
        </div>
      </div>
    </AuthPage>
  );
}

function LevelStage({ value, onSave }: { value: Level | ""; onSave: (level: Level) => void }) {
  const [selected, setSelected] = useState<Level | "">(value);
  return (
    <AuthPage back={false} progress={1 / 7} title="What level are you at now?" subtitle="This is about your current study level, not your nationality." footer={<Button block disabled={!selected} onClick={() => selected && onSave(selected)}>Continue</Button>}>
      <ChoiceList items={LEVELS} value={selected} onChange={(v) => setSelected(v as Level)} />
    </AuthPage>
  );
}

function EducationSystemStage({ profile, frame, onNext }: { profile: GlobalProfile; frame: FrameProps; onNext: () => void }) {
  const systems = useMemo(() => [...EDUCATION_SYSTEMS].sort((a, b) => systemOrder.indexOf(a.id) - systemOrder.indexOf(b.id)), []);
  const [selected, setSelected] = useState(profile.educationSystemId ?? "");
  return (
    <AuthPage {...frame} title="Which education system are you using?" subtitle="Choose the qualification system that actually describes your studies. Country and education system are separate." footer={<Button block disabled={!selected} onClick={() => { updateProfile({ educationSystemId: selected, qualificationId: undefined }); track("onboarding_education_system_set"); onNext(); }}>Continue</Button>}>
      <div role="radiogroup" aria-label="Education system" className="grid gap-2.5">
        {systems.map((system) => <Choice key={system.id} checked={selected === system.id} title={system.label} subtitle={system.availableIn.includes("*") ? "Available internationally" : system.availableIn.map(countryName).join(" · ")} onClick={() => setSelected(system.id)} />)}
      </div>
    </AuthPage>
  );
}

function QualificationStage({ profile, frame, onNext }: { profile: GlobalProfile; frame: FrameProps; onNext: () => void }) {
  const options = qualificationsForSystem(profile.educationSystemId);
  const [selected, setSelected] = useState(profile.qualificationId ?? "");
  if (!options.length) {
    return <AuthPage {...frame} title="Tell us the qualification when it matters" subtitle="This system does not need another fixed choice right now." footer={<Button block onClick={onNext}>Continue</Button>}><InfoCard>Providia will ask for a specific qualification or document only when an opportunity requires it.</InfoCard></AuthPage>;
  }
  return (
    <AuthPage {...frame} title="Which qualification best matches you?" subtitle="This helps Providia use the right terminology and evidence rules." footer={<Button block disabled={!selected} onClick={() => { updateProfile({ qualificationId: selected }); track("onboarding_qualification_set"); onNext(); }}>Continue</Button>}>
      <div role="radiogroup" aria-label="Qualification" className="grid gap-2.5">{options.map((item) => <Choice key={item.id} checked={selected === item.id} title={item.label} subtitle={item.grading?.length ? `Can use: ${item.grading.join(", ")}` : "Exact evidence depends on the opportunity"} onClick={() => setSelected(item.id)} />)}</div>
    </AuthPage>
  );
}

function StudyCountryStage({ profile, frame, onNext }: { profile: GlobalProfile; frame: FrameProps; onNext: () => void }) {
  const [selected, setSelected] = useState(profile.country ?? "");
  return (
    <AuthPage {...frame} title="Where do you currently study?" subtitle="Optional. This is study context — not citizenship or legal residence." footer={<Button block onClick={() => { updateProfile({ country: selected, countrySource: "manual" }); track("onboarding_study_country_set"); onNext(); }}>Continue</Button>}>
      <div className="grid gap-3">
        <button type="button" aria-pressed={!selected} onClick={() => setSelected("")} className={cn("flex min-h-[64px] items-center gap-3 rounded-[20px] px-4 text-left", !selected ? "bg-accent-soft shadow-[inset_0_0_0_2px_var(--pv-accent)]" : "bg-surface shadow-1")}><Globe2 aria-hidden className="size-5 text-accent-soft-ink" /><span><b className="block">Worldwide / not set yet</b><span className="text-[14px] text-ink-3">Do not assume a home market.</span></span></button>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{BROWSE_COUNTRIES.map((code) => <button key={code} type="button" aria-pressed={selected === code} onClick={() => setSelected(code)} className={cn("min-h-12 rounded-[16px] px-3 text-[14px] font-semibold", selected === code ? "bg-ink text-bg" : "bg-surface text-ink-2 shadow-[inset_0_0_0_1px_var(--pv-line)]")}>{countryName(code)}</button>)}</div>
      </div>
    </AuthPage>
  );
}

function FieldStage({ profile, frame, onNext }: { profile: GlobalProfile; frame: FrameProps; onNext: () => void }) {
  const [field, setField] = useState(profile.course || profile.fields[0] || "");
  return (
    <AuthPage {...frame} title="What field are you focused on?" subtitle="Use the field you want Providia to prioritize. You can change it later." footer={<Button block disabled={!field.trim()} onClick={() => { const value = field.trim(); updateProfile({ course: value, fields: value ? [value, ...profile.fields.filter((item) => item !== value)] : profile.fields }); track("onboarding_field_set"); onNext(); }}>Continue</Button>}>
      <label className="grid gap-2"><span className="text-[14px] font-semibold text-ink-2">Field or programme</span><input value={field} onChange={(e) => setField(e.target.value)} placeholder="e.g. Computer Science" autoComplete="off" className="min-h-[56px] rounded-[18px] border border-line bg-surface px-4 text-[17px] text-ink outline-none focus:border-accent focus:shadow-[0_0_0_4px_var(--pv-accent-soft)]" /></label>
    </AuthPage>
  );
}

function DestinationStage({ profile, frame, onNext }: { profile: GlobalProfile; frame: FrameProps; onNext: () => void }) {
  const initial = profile.constraints?.destinations ?? [];
  const [selected, setSelected] = useState<string[]>(initial);
  const toggle = (code: string) => setSelected((current) => current.includes(code) ? current.filter((item) => item !== code) : [...current, code]);
  return (
    <AuthPage {...frame} title="Where would you consider going?" subtitle="Choose any destinations you genuinely want. Leave it Worldwide to keep every destination in play." footer={<Button block onClick={() => { updateProfile({ constraints: { ...profile.constraints, destinations: selected } }); track("onboarding_destinations_set"); onNext(); }}>Continue</Button>}>
      <button type="button" aria-pressed={!selected.length} onClick={() => setSelected([])} className={cn("mb-3 flex min-h-12 w-full items-center justify-between rounded-[18px] px-4 text-left font-semibold", !selected.length ? "bg-accent-soft text-accent-soft-ink shadow-[inset_0_0_0_2px_var(--pv-accent)]" : "bg-surface shadow-1")}><span>Worldwide</span>{!selected.length ? <Check aria-hidden className="size-5" /> : null}</button>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{BROWSE_COUNTRIES.map((code) => <button key={code} type="button" aria-pressed={selected.includes(code)} onClick={() => toggle(code)} className={cn("min-h-12 rounded-[16px] px-3 text-[14px] font-semibold", selected.includes(code) ? "bg-ink text-bg" : "bg-surface text-ink-2 shadow-[inset_0_0_0_1px_var(--pv-line)]")}>{countryName(code)}</button>)}</div>
    </AuthPage>
  );
}

function FundingStage({ profile, frame, onNext }: { profile: GlobalProfile; frame: FrameProps; onNext: () => void }) {
  const [selected, setSelected] = useState<GlobalProfileFields["fundingPreference"]>(profile.fundingPreference ?? "any");
  const items = [
    { value: "any", label: "Any useful funding", sub: "Show full and partial funding when relevant" },
    { value: "partial", label: "Partial or better", sub: "Prioritize meaningful financial support" },
    { value: "full", label: "Full funding", sub: "Prioritize opportunities that cover the major costs" },
  ];
  return (
    <AuthPage {...frame} title="What funding level do you need?" subtitle="This changes ranking, not the Providia brand or the truth of an opportunity." footer={<Button block onClick={() => { updateProfile({ fundingPreference: selected, constraints: { ...profile.constraints, fullFundingOnly: selected === "full" } }); track("onboarding_funding_set"); onNext(); }}>Continue</Button>}>
      <ChoiceList items={items} value={selected ?? "any"} onChange={(value) => setSelected(value as GlobalProfileFields["fundingPreference"])} />
    </AuthPage>
  );
}

interface FrameProps { back: false | (() => void); progress: number; topRight?: React.ReactNode }
function ChoiceList({ items, value, onChange }: { items: Array<{ value: string; label: string; sub: string }>; value: string; onChange: (value: string) => void }) {
  return <div role="radiogroup" className="grid gap-2.5">{items.map((item) => <Choice key={item.value} checked={value === item.value} title={item.label} subtitle={item.sub} onClick={() => onChange(item.value)} />)}</div>;
}
function Choice({ checked, title, subtitle, onClick }: { checked: boolean; title: string; subtitle: string; onClick: () => void }) {
  return <button type="button" role="radio" aria-checked={checked} onClick={() => { haptic("select"); onClick(); }} className={cn("flex min-h-[72px] items-center gap-4 rounded-[22px] px-4 py-3 text-left transition-[background-color,box-shadow,transform] active:scale-[.99]", checked ? "bg-accent-soft shadow-[inset_0_0_0_2px_var(--pv-accent)]" : "bg-surface shadow-1")}><span className="min-w-0 flex-1"><b className="block text-[17px] text-ink">{title}</b><span className="mt-0.5 block text-[14px] leading-5 text-ink-3">{subtitle}</span></span><span aria-hidden className={cn("grid size-6 place-content-center rounded-full", checked ? "bg-accent text-accent-ink" : "shadow-[inset_0_0_0_2px_var(--pv-line-strong)]")}>{checked ? <Check className="size-4" strokeWidth={2.6} /> : null}</span></button>;
}
function InfoCard({ children }: { children: React.ReactNode }) { return <div className="rounded-[24px] border border-line bg-surface p-5 text-[15px] leading-6 text-ink-2">{children}</div>; }
