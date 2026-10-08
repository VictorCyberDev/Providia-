"use client";
import { SubPage } from "@/components/account/SubPage";
import { GoalsEditor } from "@/components/intel/GoalsEditor";

export default function GoalsPage() {
  return (
    <SubPage title="Goals and preferences" subtitle="Optional. Helps Providia rank and explain your matches.">
      <GoalsEditor />
    </SubPage>
  );
}
