import type { DistributableAsset, WebPayload } from "../types";
import { truncate } from "./text";

/** Providia web: the canonical page itself. The payload is its publication record and its search/preview metadata. */
export function compileWeb(a: DistributableAsset): WebPayload {
  return { channel: "web", path: a.path, canonicalUrl: a.canonicalUrl, title: truncate(a.title, 70), description: truncate(a.summary, 160), updatedOn: a.updatedOn };
}
