import type { Metadata } from "next";
import { CookieSettingsPage } from "@/components/consent/CookieSettingsPage";

export const metadata: Metadata = { title: "Cookie settings", description: "Choose what runs on this device." };

export default function Page() {
  return (
    <div className="mx-auto max-w-[640px] px-5 pb-12 pt-6 lg:pt-12">
      <h1 className="mb-4 text-[34px] font-[720] leading-10 tracking-[-0.03em]">Cookie settings</h1>
      <CookieSettingsPage />
    </div>
  );
}
