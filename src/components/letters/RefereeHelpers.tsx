"use client";
import { useEffect, useRef, useState } from "react";
import { Copy, Mail, ListChecks } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { toast } from "@/components/ui/Toast";
import { AiLabel } from "@/components/workspace/ui";
import { services } from "@/services";

/** Request email + brag sheet for asking a referee. Canned AI, honestly labelled; the user sends it themselves. */
export function RefereeHelpers({ input }: { input: Record<string, string> }) {
  const [kind, setKind] = useState<"request-email" | "brag-sheet" | null>(null);
  const [text, setText] = useState("");
  const [done, setDone] = useState(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const run = async (k: "request-email" | "brag-sheet") => {
    abort.current?.abort();
    const ctl = new AbortController();
    abort.current = ctl;
    setKind(k);
    setText("");
    setDone(false);
    let out = "";
    await services.ai.draft(k, input, { signal: ctl.signal, onToken: (t) => ((out += t), setText(out)) });
    if (!ctl.signal.aborted) setDone(true);
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Button variant="quiet" size="md" icon={<Mail />} onClick={() => void run("request-email")}>
          Draft a request email
        </Button>
        <Button variant="quiet" size="md" icon={<ListChecks />} onClick={() => void run("brag-sheet")}>
          Make a brag sheet
        </Button>
      </div>
      {kind && (
        <div className="rounded-md bg-surface-2 p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[14px] font-semibold text-ink">{kind === "request-email" ? "Request email" : "Brag sheet"}</span>
            <AiLabel />
          </div>
          <p aria-live="polite" aria-busy={!done} className="whitespace-pre-wrap text-[15px] leading-[22px] text-ink-2">
            {text || "Writing…"}
          </p>
          <p className="mt-3 text-[13px] leading-5 text-ink-3">Fill in the [brackets] and edit it in your own words. You send it yourself — we never email your referee.</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-3"
            icon={<Copy />}
            disabled={!done}
            onClick={() => {
              void navigator.clipboard?.writeText(text).then(
                () => toast("Copied. Paste it into your own email."),
                () => toast("Couldn’t copy. Select the text and copy it instead.", { tone: "error" }),
              );
            }}
          >
            Copy
          </Button>
        </div>
      )}
    </div>
  );
}
