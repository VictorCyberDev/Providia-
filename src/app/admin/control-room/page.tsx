import type { Metadata } from "next";
import { ControlRoom } from "@/components/admin/ControlRoom";

export const metadata: Metadata = { title: "Control Room" };

export default function ControlRoomPage() {
  return <ControlRoom />;
}
