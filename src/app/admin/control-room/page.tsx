import type { Metadata } from "next";
import { ControlRoom } from "@/components/admin/ControlRoom";
import { ControlRoomSections, SectionsNotice } from "@/components/admin/control-room/ControlRoomSections";
import { adminAccess } from "@/lib/control-room/server";

export const metadata: Metadata = { title: "Control Room" };
// Per-request: reads the session cookie and live tables. Each section streams behind its own Suspense boundary.
export const dynamic = "force-dynamic";

export default async function ControlRoomPage() {
  const access = await adminAccess();
  return (
    <div className="flex flex-col gap-8">
      <ControlRoom />
      {access.status === "ok" ? <ControlRoomSections deps={access.deps} /> : <SectionsNotice kind={access.status} />}
    </div>
  );
}
