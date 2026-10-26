import type { Metadata } from "next";
import { BellRing, WifiOff, Zap, ShieldCheck } from "lucide-react";
import { InstallButton, InstallSteps } from "@/components/shell/InstallApp";

export const metadata: Metadata = {
  title: "Get the Providia app",
  description: "Install Providia on your Android phone or iPhone in a few seconds. No app store, and saved scholarships open offline.",
  alternates: { canonical: "/install" },
};

const PERKS = [
  { icon: Zap, title: "Opens like an app", body: "Full screen from your home screen, no browser bar." },
  { icon: WifiOff, title: "Works with poor network", body: "Saved scholarships and drafts open offline." },
  { icon: BellRing, title: "Reminders before saved deadlines", body: "Your saved deadlines and checklist open from your home screen. Reminders arrive by email and inside the app when you switch them on. Lock-screen alerts are not available yet." },
  { icon: ShieldCheck, title: "No app store", body: "It is the same website saved to your home screen. Your browser asks before the app uses your camera, microphone or notifications." },
];

/** Public install page (link it from ads and social posts: providia.app/install). */
export default function InstallPage() {
  return (
    <div className="mx-auto max-w-[760px] px-5 pb-16 pt-6 lg:pt-14">
      <header className="mb-8 flex flex-col gap-3">
        <h1 className="text-[34px] font-[740] leading-10 tracking-[-0.035em] lg:text-[48px] lg:leading-[52px]">Get the Providia app</h1>
        <p className="text-[17px] leading-[26px] text-ink-2 lg:text-[19px] lg:leading-[29px]">
          Add Providia to your home screen in a few seconds. No app store needed.
        </p>
      </header>

      <div className="mb-10 max-w-sm">
        <InstallButton block />
      </div>

      <ul className="mb-12 grid gap-4 sm:grid-cols-2">
        {PERKS.map(({ icon: Icon, title, body }) => (
          <li key={title} className="flex gap-3 rounded-lg bg-surface p-4 shadow-1">
            <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-accent-soft-ink" strokeWidth={1.8} />
            <div>
              <p className="text-[16px] font-[650] text-ink">{title}</p>
              <p className="text-[14px] leading-5 text-ink-3">{body}</p>
            </div>
          </li>
        ))}
      </ul>

      <section className="flex flex-col gap-8">
        <div>
          <h2 className="mb-3 text-[22px] font-[700] tracking-[-0.02em]">Android (Chrome)</h2>
          <InstallSteps platform="android" />
        </div>
        <div>
          <h2 className="mb-3 text-[22px] font-[700] tracking-[-0.02em]">iPhone and iPad (Safari)</h2>
          <InstallSteps platform="ios" />
        </div>
        <div>
          <h2 className="mb-3 text-[22px] font-[700] tracking-[-0.02em]">Opened from Instagram, Facebook or TikTok?</h2>
          <InstallSteps platform="inapp" />
        </div>
        <div>
          <h2 className="mb-3 text-[22px] font-[700] tracking-[-0.02em]">Computer</h2>
          <InstallSteps platform="desktop" />
        </div>
        <p className="text-[14px] leading-5 text-ink-3">
          To remove it, press and hold the Providia icon and choose Remove (iPhone) or Uninstall (Android). Your account and the data synced to it stay online.
        </p>
      </section>
    </div>
  );
}
