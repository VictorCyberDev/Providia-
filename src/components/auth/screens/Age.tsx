"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/Field";
import { haptic } from "@/lib/haptics";
import { getState, setState } from "@/lib/store";
import { AuthPage, OrDivider } from "../AuthPage";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function ageOn(dob: Date, now = new Date()) {
  let a = now.getFullYear() - dob.getFullYear();
  const m = now.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) a--;
  return a;
}

/** 12.1 — date of birth, or just confirm 18+ (DOB is only needed for age-limited scholarships, n17). */
export function Age() {
  const router = useRouter();
  const [day, setDay] = useState("");
  const [month, setMonth] = useState("");
  const [year, setYear] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const thisYear = new Date().getFullYear();

  useEffect(() => {
    if (!getState().user) router.replace("/signup");
  }, [router]);

  function adult(dob: string | null) {
    setState((s) => ({ ...s, profile: { ...s.profile, isAdult: true, dob, guardian: null } }));
    haptic("success");
    router.push("/onboarding");
  }

  function submit() {
    if (!day || !month || !year) {
      setErr("Pick your day, month and year of birth. Or confirm you’re 18 or older below.");
      haptic("error");
      return;
    }
    const d = new Date(Number(year), Number(month) - 1, Number(day));
    if (d.getMonth() !== Number(month) - 1) {
      setErr(`${MONTHS[Number(month) - 1]} doesn’t have ${day} days. Check the day.`);
      return;
    }
    const iso = `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    const a = ageOn(d);
    if (a < 13) {
      setErr("Providia is for students aged 13 and over. A parent or teacher can explore scholarships with you on the public pages.");
      return;
    }
    if (a >= 18) return adult(iso);
    setState((s) => ({ ...s, profile: { ...s.profile, isAdult: false, dob: iso, guardian: s.profile.guardian ?? { name: "", email: "", status: "none" } } }));
    router.push("/guardian");
  }

  return (
    <AuthPage
      back={false}
      title="When were you born?"
      subtitle="Some scholarships have age limits, and the law protects younger users."
      footer={
        <Button block onClick={submit} data-testid="age-continue">
          Continue
        </Button>
      }
    >
      <fieldset className="grid grid-cols-[1fr_1.5fr_1.2fr] gap-2.5">
        <legend className="sr-only">Date of birth</legend>
        <SelectField label="Day" value={day} onChange={(e) => { setDay(e.target.value); setErr(null); }} error={null}>
          <option value="">Day</option>
          {Array.from({ length: 31 }, (_, i) => (
            <option key={i} value={String(i + 1)}>
              {i + 1}
            </option>
          ))}
        </SelectField>
        <SelectField label="Month" value={month} onChange={(e) => { setMonth(e.target.value); setErr(null); }}>
          <option value="">Month</option>
          {MONTHS.map((m, i) => (
            <option key={m} value={String(i + 1)}>
              {m}
            </option>
          ))}
        </SelectField>
        <SelectField label="Year" value={year} onChange={(e) => { setYear(e.target.value); setErr(null); }}>
          <option value="">Year</option>
          {Array.from({ length: 70 }, (_, i) => thisYear - 10 - i).map((y) => (
            <option key={y} value={String(y)}>
              {y}
            </option>
          ))}
        </SelectField>
      </fieldset>
      {err && (
        <p role="alert" className="-mt-2 text-[15px] leading-[21px] text-danger">
          {err}
        </p>
      )}
      <OrDivider />
      <Button variant="secondary" block onClick={() => adult(null)} data-testid="confirm-18">
        I’d rather just confirm I’m 18 or older
      </Button>
      <p className="text-[13px] leading-[18px] text-ink-3">We only need your date of birth for scholarships with an age limit. You can add it later in Me › Profile.</p>
    </AuthPage>
  );
}
