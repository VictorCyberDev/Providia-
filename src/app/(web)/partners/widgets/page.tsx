import type { Metadata } from "next";
import Link from "next/link";
import { Block, SimplePage } from "@/components/web/SimplePage";
import { SITE_URL } from "@/lib/config";
import { parseWidgetParams, WIDGETS, type Widget } from "@/domain/partners/widgets";
import { buildWidgetModel } from "@/lib/widgets/data";
import { renderWidget } from "@/lib/widgets/render";
import { loadDeps } from "@/lib/widgets/server";
import { iframeSnippet, scriptSnippet } from "@/lib/widgets/snippet";

const DESCRIPTION = "Live previews and copy-paste iframe code for Providia's four free widgets, with the security and privacy rules each one follows.";
export const metadata: Metadata = { title: "Widgets for partners", description: DESCRIPTION, alternates: { canonical: "/partners/widgets" } };
export const revalidate = 3600;

const COPY: Record<Widget, { title: string; text: string; options: string }> = {
  opportunities: { title: "Checked opportunities", text: "Open listings Providia has checked, nearest deadline first, with the date each was last checked.", options: "limit (1-10), level (secondary, undergraduate, postgraduate), field (engineering, medicine, law, business, science, computing, arts)" },
  funding: { title: "Open funding", text: "The same checked listings, fully funded first, with the amount as the provider publishes it.", options: "limit (1-10), level, field" },
  readiness: { title: "Application readiness", text: "Documents that open, checked listings ask for most often, counted from the listings.", options: "limit (1-10), level, field" },
  roadmap: { title: "Learning roadmap", text: "Ordered courses from Providia's published curriculum, with hours. Pick a roadmap inside the widget, or fix one with path=<roadmap id>.", options: "limit (1-10), path" },
};

export default function WidgetsPage() {
  const deps = loadDeps();
  return (
    <SimplePage eyebrow="Partners" title="Widgets" lede="Paste an iframe. That is all. Each widget is a small server-rendered page of public, source-checked data: read only, no cookies, no third-party requests.">
      {WIDGETS.map((w) => {
        const html = renderWidget(buildWidgetModel(w, parseWidgetParams(new URLSearchParams("limit=3")), deps), { siteUrl: SITE_URL, key: null, theme: "light" });
        const snippet = iframeSnippet({ siteUrl: SITE_URL, widget: w, key: "pk_yourkey" }) ?? "";
        return (
          <Block key={w} title={COPY[w].title}>
            <p className="mb-3">{COPY[w].text}</p>
            <iframe title={`${COPY[w].title} preview`} srcDoc={html} sandbox="allow-popups allow-popups-to-escape-sandbox" loading="lazy" className="mb-3 h-[360px] w-full rounded-md border border-line bg-white" />
            <p className="mb-1 text-[13px] font-semibold text-ink">Embed code</p>
            <pre tabIndex={0} aria-label="Code to copy" className="mb-3 overflow-x-auto rounded-md bg-surface-2 p-3 text-[12.5px] leading-5 text-ink">
              <code>{snippet}</code>
            </pre>
            <p className="text-[13px] text-ink-3">
              URL: <code>{`/embed/v1/${w}`}</code>. Options: {COPY[w].options}; <code>theme</code> (light, dark, auto); <code>key</code> (your public partner key, optional).
            </p>
          </Block>
        );
      })}

      <Block title="Optional: cite Providia on your page">
        <p className="mb-2">The widget footer includes a Providia link inside the embedded frame. If you want a direct citation link from your own website, add a normal anchor beside the iframe. This is the link search engines can associate with your page:</p>
        <pre tabIndex={0} aria-label="Optional Providia citation link" className="mb-3 overflow-x-auto rounded-md bg-surface-2 p-3 text-[12.5px] leading-5 text-ink">
          <code>{"<p>Opportunity listings by <a href=\"" + SITE_URL + "/\" rel=\"noopener\">Providia</a>.</p>"}</code>
        </pre>
        <p>Use the link only where the widget or source is useful to your readers. Keep the anchor natural; do not add sitewide keyword-rich links or imply that Providia endorses your organisation.</p>
      </Block>

      <Block title="Optional: resize automatically">
        <p className="mb-2">The iframe above has a fixed height and needs no script. If you want it to fit its content, add <code>resize=1</code> to the URL, mark the iframe with <code>data-providia</code>, and add one script tag:</p>
        <pre tabIndex={0} aria-label="Code to copy" className="mb-3 overflow-x-auto rounded-md bg-surface-2 p-3 text-[12.5px] leading-5 text-ink">
          <code>{`${iframeSnippet({ siteUrl: SITE_URL, widget: "opportunities", key: "pk_yourkey", resize: true })}\n${scriptSnippet(SITE_URL)}`}</code>
        </pre>
        <p>
          The script does one thing: it sets the height of iframes marked <code>data-providia</code>. It talks only to the Providia origin, accepts a message only from the frame it belongs to, and the widget answers only the page that framed it (and, if you set an allow-list, only a page on it). It reads nothing from your page, sets no cookie and makes no request.
        </p>
      </Block>

      <Block title="Security and privacy rules">
        <ul className="flex flex-col gap-2 pl-5">
          <li className="list-disc">Public data only. A widget cannot read an account, a profile, a document or an eligibility result, and cannot write anything.</li>
          <li className="list-disc">Text from providers is always escaped. Links point only to pages on Providia, never to a provider-supplied address.</li>
          <li className="list-disc">A strict content policy: no scripts (except the optional resize handshake, by hash), no images, fonts, frames, forms or network connections.</li>
          <li className="list-disc">Rate limited per network and per partner key, with a daily cap per key. Responses are cacheable.</li>
          <li className="list-disc">Your partner key is public. It identifies your site for counts and limits and grants nothing else. If it is misused, we switch that key off and your widget keeps working anonymously after you remove it.</li>
          <li className="list-disc">Only <code>/embed/</code> pages can be framed. The rest of Providia cannot.</li>
        </ul>
        <p className="mt-3">
          Want a key or an allow-list? <Link href="/contact">Contact us</Link>.
        </p>
      </Block>
    </SimplePage>
  );
}
