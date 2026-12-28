import type { Metadata } from "next";
import Link from "next/link";
import { Block, SimplePage } from "@/components/web/SimplePage";
import { JsonLd } from "@/components/web/JsonLd";
import { getPolicy } from "@/components/web/legal-content";
import { webPageLd } from "@/lib/jsonld";
import { CHECK_LABEL, ELIGIBILITY_ORDER, ELIGIBILITY_STATES, FIT_LABEL, NOT_ELIGIBLE_SHORT, PRIORITY_LABEL, RECENT_DAYS, TRUST_TERMS, VERIFIED_NOTE } from "@/lib/trust-glossary";

const TITLE = "How Providia finds, checks and labels opportunities";
const DESCRIPTION = "Where listings come from, how check dates work, the four eligibility states, how often listings are updated, how AI is used, and what Providia's labels do not claim.";

export const metadata: Metadata = { title: "Methodology", description: DESCRIPTION, alternates: { canonical: "/methodology" } };

/** Reuse the published policy wording (Editorial Policy, AI Usage Policy) instead of restating it. */
function policyText(slug: "editorial" | "ai-policy", id: string): string[] {
  const section = getPolicy(slug).sections.find((s) => s.id === id);
  if (!section || section.kind === "cookies") throw new Error(`Missing policy section ${slug}/${id}`);
  return section.structure.split("\n\n");
}

const P = ({ children }: { children: React.ReactNode }) => <p className="mb-2 last:mb-0">{children}</p>;
const Paras = ({ texts }: { texts: string[] }) => (
  <>
    {texts.map((t) => (
      <P key={t}>{t}</P>
    ))}
  </>
);
const Term = ({ label, meaning }: { label: string; meaning: string }) => (
  <li className="flex flex-col gap-0.5">
    <span className="font-semibold text-ink">{label}</span>
    <span>{meaning}</span>
  </li>
);

export default function Methodology() {
  return (
    <>
      <JsonLd data={webPageLd({ path: "/methodology", name: TITLE, description: DESCRIPTION })} />
      <SimplePage eyebrow="Methodology" title={TITLE} lede="What our labels mean, how sources are handled, and where automated collection ends and human editorial review begins.">
        <Block title="Where listings come from">
          <P>Details are taken from the official source and summarised in our own words with AI assistance, then checked against the source before publishing.</P>
          <Paras texts={policyText("editorial", "sources")} />
        </Block>

        <Block title="How check dates work">
          <P>
            Every listing shows the date we last checked it against its official page. Within {RECENT_DAYS} days the label counts the days, for example “{CHECK_LABEL.days(3)}”. After {RECENT_DAYS} days it reads “{CHECK_LABEL.stale}”.
          </P>
          <ul className="mt-2 flex flex-col gap-3">
            <Term label={TRUST_TERMS.checkedRecently.label} meaning={TRUST_TERMS.checkedRecently.meaning} />
            <Term label={TRUST_TERMS.checkedStale.label} meaning={TRUST_TERMS.checkedStale.meaning} />
            <Term label={TRUST_TERMS.warning.label} meaning={TRUST_TERMS.warning.meaning} />
          </ul>
          <P>{VERIFIED_NOTE}</P>
        </Block>

        <Block title="The four eligibility states">
          <P>When you are signed in, each listing is compared with your profile and shows one of four states. Missing information is never counted as a pass or a fail.</P>
          <ul className="mt-2 flex flex-col gap-3">
            {ELIGIBILITY_ORDER.map((state) => (
              <Term key={state} label={ELIGIBILITY_STATES[state].label} meaning={ELIGIBILITY_STATES[state].meaning} />
            ))}
          </ul>
          <P>
            “{ELIGIBILITY_STATES.likely.label}” and “{ELIGIBILITY_STATES["cannot-tell"].label}” are used for eligibility only. The private order of your own picks uses different words: “{PRIORITY_LABEL["needs-review"]}” when a listing’s eligibility or check date needs attention, and “{PRIORITY_LABEL["need-more-information"]}” when your profile is missing something.
          </P>
          <P>
            Fit is separate from eligibility. It compares a listing with your stated preferences and appears as a label (“{FIT_LABEL.strong}”, “{FIT_LABEL.good}”, “{FIT_LABEL.mixed}”, “{FIT_LABEL.limited}” or “{FIT_LABEL.unknown}”), or “{NOT_ELIGIBLE_SHORT}” when you are not eligible. It is never a number and never a chance of winning.
          </P>
        </Block>

        <Block title="How often listings are updated">
          <P>
            Automated collection helps discover and structure new calls. Source checks and editorial review are separate steps: an automated-summary label does not mean a human editor reviewed the copy. Listings are not guaranteed to be rechecked on a fixed daily schedule. The date on each page records the latest source check, not a promise that the provider has made no later changes. Confirm the live call before applying.
          </P>
        </Block>

        <Block title="How AI is used">
          <Paras texts={policyText("ai-policy", "articles")} />
          <Paras texts={policyText("ai-policy", "authorship")} />
          <P>
            Read the <Link href="/ai-policy">AI Usage and Data Policy</Link>.
          </P>
        </Block>

        <Block title="Payment, sponsorship and ranking">
          <P>Paying for Plus, buying an ad or sponsoring a listing does not change how a listing is checked, how your eligibility is worked out, or the order of your picks.</P>
          <Paras texts={policyText("editorial", "sponsorship")} />
          <Paras texts={policyText("editorial", "ads")} />
        </Block>

        <Block title="What Providia does not claim">
          <ul className="flex list-disc flex-col gap-1.5 pl-5">
            <li>It does not guarantee that you will be selected, and it does not estimate your chance of winning.</li>
            <li>A check date is not verification, and fit is not a score.</li>
            <li>A Warning label lists warning signs. It is not a verdict that a listing is or is not a scam, so look at the official source yourself.</li>
            <li>It does not submit applications for you, and it cannot know whether a submission on an official portal succeeded. Marking an application as submitted is your own record.</li>
            <li>Details we could not confirm are marked “check the official page”, never stated as fact.</li>
          </ul>
        </Block>

        <Block title="Corrections">
          <Paras texts={policyText("editorial", "corrections")} />
          <P>
            Read the <Link href="/editorial">Editorial Policy</Link>.
          </P>
        </Block>
      </SimplePage>
    </>
  );
}
