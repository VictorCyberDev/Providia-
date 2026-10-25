"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { TextArea } from "@/components/ui/Field";
import { authHeader } from "@/lib/supabase/client";
import type { PublicProject } from "@/lib/mastery/content";
import { masteryCall, statusText, type SubmissionViewData } from "./api";
import { SubmissionResult } from "./SubmissionResult";

export function ProjectSubmit({ project }: { project: PublicProject }) {
  const [document, setDocument] = useState("");
  const [results, setResults] = useState("");
  const [links, setLinks] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<SubmissionViewData | null>(null);

  async function submit() {
    setBusy(true);
    setErr(null);
    let filePath: string | undefined;
    if (file) {
      const form = new FormData();
      form.set("file", file);
      const up = await fetch("/api/mastery/uploads", { method: "POST", headers: await authHeader(), body: form }).catch(() => null);
      const upBody = (await up?.json().catch(() => null)) as { path?: string; message?: string } | null;
      if (!up?.ok || !upBody?.path) {
        setBusy(false);
        setErr(upBody?.message ?? "The file could not be uploaded.");
        return;
      }
      filePath = upBody.path;
    }
    const r = await masteryCall<{ submission: SubmissionViewData }>("/api/mastery/submissions", {
      body: { taskKind: "project", taskId: project.id, document, results, links: links.split(/\s+/).filter(Boolean), ...(filePath ? { file: { path: filePath } } : {}) },
    });
    setBusy(false);
    if (r.ok && r.data?.submission) setResult(r.data.submission);
    else setErr(statusText(r.status, r.data));
  }

  if (result) return <SubmissionResult initial={result} retryHref={`/app/proof/projects/${project.id}`} />;

  return (
    <div className="space-y-6" data-testid="project-submit">
      <section className="rounded-lg bg-surface p-5 shadow-1">
        <p className="whitespace-pre-line text-[15px] leading-6 text-ink-2">{project.brief}</p>
        <h2 className="mt-4 text-[15px] font-[650] text-ink">Expected outputs</h2>
        <ul className="mt-1 list-disc pl-5 text-[15px] leading-6 text-ink-2">{project.expectedOutputs.map((o) => <li key={o}>{o}</li>)}</ul>
      </section>

      <TextArea label="Report (markdown)" value={document} onChange={(e) => setDocument(e.target.value)} className="min-h-72" hint="Use the headings the brief lists." />
      {project.rubric.required.some((r) => /results json/i.test(r)) && <TextArea label="Results (JSON)" value={results} onChange={(e) => setResults(e.target.value)} className="min-h-28 font-mono text-[14px]" hint='For example {"correct": 17, "total": 20, "reported": 0.85}' spellCheck={false} />}
      <TextArea label="Public https links (one per line)" value={links} onChange={(e) => setLinks(e.target.value)} className="min-h-24" hint="Code, demo or notebook. Links are shown to the reviewer; Providia does not open them." spellCheck={false} />
      {project.allowFile && (
        <div className="space-y-2">
          <label htmlFor="proof-file" className="block text-sm font-[560] text-ink-2">Optional file (PDF, image, text, Markdown, CSV or JSON, up to 5 MB)</label>
          <input id="proof-file" type="file" accept=".pdf,.png,.jpg,.jpeg,.txt,.md,.csv,.json" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block w-full text-[15px] text-ink-2" />
          <p className="text-[13px] text-ink-3">Stored privately. Only you and a reviewer can open it, through a link that expires in a minute.</p>
        </div>
      )}

      <details className="rounded-lg bg-surface-2 p-4 text-[14px] leading-5 text-ink-2">
        <summary className="cursor-pointer font-semibold text-ink">How this is evaluated</summary>
        <p className="mt-2">Required checks (all must pass):</p>
        <ul className="list-disc pl-5">{project.rubric.required.map((r) => <li key={r}>{r}</li>)}</ul>
        <p className="mt-2">Judged by a person or an automated evaluator that only proposes scores:</p>
        <ul className="list-disc pl-5">{project.rubric.judged.map((j) => <li key={j.id}><strong>{j.label}.</strong> {j.descriptor}</li>)}</ul>
      </details>

      {err && <p role="alert" className="text-[14px] text-danger">{err}</p>}
      <Button loading={busy} onClick={submit}>Submit for evaluation</Button>
    </div>
  );
}
