import { adminOnly, noStore } from "@/lib/admin-server";

/** Whether the signed-in person may open /admin (used to show the shortcut in Me). */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const g = await adminOnly(request);
  return Response.json({ admin: !("error" in g) }, { headers: noStore });
}
