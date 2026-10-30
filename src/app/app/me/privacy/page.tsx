"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Cookie, Download, FileClock, FolderLock, Globe2, MessageSquareWarning, Trash2 } from "lucide-react";
import { Group } from "@/components/ui/Card";
import { ListRow } from "@/components/ui/ListRow";
import { SubPage } from "@/components/account/SubPage";
import { ConsentList } from "@/components/account/ConsentList";
import { DataStoredSheet } from "@/components/account/DataStoredSheet";
import { DeletionBanner } from "@/components/account/DeletionBanner";
import { openCookieSettings } from "@/components/account/cookieSettings";
import { countryName } from "@/data";
import { useStore, type State } from "@/lib/store";

const selLogCount = (s: State) => s.consentLog.length;
const selCountry = (s: State) => s.profile.country;
const selVault = (s: State) => s.vault.length;
const selComplaints = (s: State) => s.complaints;
const I = { strokeWidth: 1.8, "aria-hidden": true } as const;

export default function PrivacyPage() {
  const router = useRouter();
  const logCount = useStore(selLogCount);
  const country = useStore(selCountry);
  const vault = useStore(selVault);
  const complaints = useStore(selComplaints);
  const [stored, setStored] = useState(false);
  const open = complaints?.filter((c) => c.status !== "resolved").length ?? 0;

  return (
    <SubPage title="Privacy & Data" subtitle="See and control everything we hold about you.">
      <DeletionBanner />
      <div className="flex flex-col gap-6">
        <ConsentList />

        <Group title="Your data">
          <ListRow
            icon={<FileClock {...I} />}
            title="Consent history"
            subtitle={`${logCount} change${logCount === 1 ? "" : "s"} · with dates and versions`}
            href="/app/me/privacy/history"
          />
          <ListRow
            icon={<FolderLock {...I} />}
            title="Documents and where they were used"
            subtitle={`${vault} in your Vault`}
            href="/app/vault"
          />
          <ListRow icon={<Download {...I} />} title="Download my data" subtitle="JSON + file list, ready in moments" href="/app/me/privacy/download" />
          <ListRow
            icon={<Globe2 {...I} />}
            title="Where your data is stored"
            subtitle={`Transfers outside ${(country ? countryName(country) : "your country")} explained`}
            onClick={() => setStored(true)}
          />
          <ListRow
            icon={<Cookie {...I} />}
            title="Cookie settings"
            subtitle="This device only. Separate from the consents above."
            onClick={() => openCookieSettings(router.push)}
          />
          <ListRow
            icon={<MessageSquareWarning {...I} />}
            title="Raise a privacy complaint"
            subtitle={open ? `${open} open · tracked with an ID and due date` : undefined}
            href="/app/me/privacy/complaint"
          />
          <ListRow icon={<Trash2 {...I} />} iconBg="text-danger" danger title="Delete account and data" subtitle="30-day grace period to change your mind" href="/app/me/privacy/delete" />
        </Group>
      </div>
      <DataStoredSheet open={stored} onClose={() => setStored(false)} country={country} />
    </SubPage>
  );
}
