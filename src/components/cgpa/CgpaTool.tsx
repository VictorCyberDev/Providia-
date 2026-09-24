"use client";
import { Lock } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { toast } from "@/components/ui/Toast";
import { setState, useStore, type State } from "@/lib/store";
import { CgpaCalculator } from "./CgpaCalculator";
import { fmt } from "./cgpa";

const selCgpa = (s: State) => s.profile.cgpa;
const selCountry = (s: State) => s.profile.country;

/** /app/tools/cgpa — the calculator inside the app shell (no ads). */
export function CgpaTool() {
  const saved = useStore(selCgpa);
  const country = useStore(selCountry);
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader
        eyebrow="Tools"
        title="CGPA calculator"
        subtitle={
          saved ? (
            <>
              In your profile: <b className="tabular font-semibold text-ink">{fmt(saved.value)}</b> on a {saved.scale}.0 scale.
            </>
          ) : (
            "Add your courses, units and grades. Your CGPA updates as you go."
          )
        }
      />
      <CgpaCalculator
        initialScale={saved?.scale === 4 ? 4 : country && country !== "NG" && country !== "GH" ? 4 : 5}
        onSave={(value, scale) => {
          setState((s) => ({ ...s, profile: { ...s.profile, cgpa: { value, scale } } }));
          toast(`Saved to your profile: ${fmt(value)} on a ${scale}.0 scale.`);
        }}
      />
      <p className="mt-6 flex items-center gap-2 text-[13px] text-ink-3">
        <Lock aria-hidden className="size-3.5" strokeWidth={1.8} /> Your courses stay on this device. Only the CGPA you save goes to your profile.
      </p>
    </div>
  );
}
