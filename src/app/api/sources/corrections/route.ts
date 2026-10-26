import { handleCorrectionRequest } from "@/lib/sources/corrections-http";
import { correctionStore } from "@/lib/sources/corrections-server";

/**
 * POST /api/sources/corrections: the public "report a correction" intake. Creates a reviewable claim and nothing else: it never
 * edits a listing and is never applied automatically. Accepts JSON (the page's enhanced form) or a plain form post (no JavaScript).
 * All rules live in src/lib/sources/corrections*.ts and are tested there.
 */
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleCorrectionRequest(request, () => correctionStore());
}
