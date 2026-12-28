import type { Metadata } from "next";
import Link from "next/link";
import { Block, SimplePage } from "@/components/web/SimplePage";
import { JsonLd } from "@/components/web/JsonLd";
import { webPageLd } from "@/lib/jsonld";

const TITLE = "Partners: free, checked opportunity tools for your site";
const DESCRIPTION = "Universities, scholarship providers, NGOs, communities and creators can embed Providia's checked opportunity feed, funding summary, readiness checklist and learning roadmaps for free. What they do, what they do not do, and how campus ambassadors work.";

export const metadata: Metadata = { title: "Partners", description: DESCRIPTION, alternates: { canonical: "/partners" } };

const P = ({ children }: { children: React.ReactNode }) => <p className="mb-2 last:mb-0">{children}</p>;
const Li = ({ children }: { children: React.ReactNode }) => <li className="list-disc">{children}</li>;

export default function Partners() {
  return (
    <>
      <JsonLd data={webPageLd({ path: "/partners", name: TITLE, description: DESCRIPTION })} />
      <SimplePage eyebrow="Partners" title="Free, checked opportunity tools for your site" lede="Providia checks scholarships, fellowships and grants against their official pages and shows when each was last checked. Four read-only widgets put that checked information on your own pages. They cost nothing, need no account and set no cookies.">
        <Block title="The four widgets">
          <ul className="flex flex-col gap-3 pl-5">
            <Li>
              <strong>Checked opportunities.</strong> Open listings Providia has checked, nearest deadline first, each with its deadline and last-checked date. Filter by study level or field.
            </Li>
            <Li>
              <strong>Open funding.</strong> The same checked listings framed as funding: how fully funded each is and the amount as the provider publishes it.
            </Li>
            <Li>
              <strong>Application readiness.</strong> The documents that open, checked listings ask for most often, counted from the listings themselves (only requirements Providia has confirmed), with a link to the free eligibility checker.
            </Li>
            <Li>
              <strong>Learning roadmap.</strong> An ordered learning path from Providia&rsquo;s published curriculum with the hours each course takes. Courses that are not published are not listed.
            </Li>
          </ul>
          <P>
            <Link href="/partners/widgets">See live previews and copy the embed code</Link>.
          </P>
        </Block>

        <Block title="What a widget does and does not do">
          <ul className="flex flex-col gap-2 pl-5">
            <Li>It reads only public, source-checked data. It never shows or collects anything about the people who view it.</Li>
            <Li>It cannot change any data. There is no write path from a widget to Providia&rsquo;s records, and the partner key in the address grants no access beyond what any visitor has.</Li>
            <Li>It sets no cookies, loads no third-party scripts, fonts or images, and works without JavaScript. An optional one-line script can resize the frame; the plain iframe works without it.</Li>
            <Li>It shows a visible &ldquo;Powered by Providia&rdquo; link. That link is the only thing we ask for.</Li>
            <Li>You can limit which sites may show your widget. Without a limit, any HTTPS page can.</Li>
            <Li>Plus status, sponsorship and payment never change which listings appear or in what order.</Li>
          </ul>
        </Block>

        <Block title="Cite, embed and share">
          <P>Universities, student unions, libraries, NGOs and career offices can link directly to a programme page, cite our methodology when explaining how listings are checked, or embed one of the free public widgets in a scholarship or careers bulletin. Each widget includes a visible “Powered by Providia” link inside the embedded frame. If you want a direct citation link from your own website, the widget guide provides optional HTML to place beside the iframe.</P>
          <P>We do not buy links, require reciprocal links, or pay for rankings. Partners should link only where the resource is useful to their readers and should describe the relationship accurately. A widget or link does not imply that a university or provider endorses Providia.</P>
          <P><Link href="/partners/widgets">Preview the widgets and copy the embed code</Link> · <Link href="/methodology">Read the methodology</Link> · <Link href="/editorial">Read the editorial policy</Link>.</P>
        </Block>

        <Block title="Who it is for">
          <P>Career and scholarship offices, student unions, NGOs and communities that already point students to opportunities, and scholarship providers who want their own checked listings easy to find. We do not claim any partnership, endorsement or relationship with a provider unless it has told us so in writing, and what a widget shows is never influenced by payment or sponsorship.</P>
        </Block>

        <Block title="How we reach out to providers">
          <P>We write only to providers already in our source network, only to a contact the provider published or gave us, at an address under a domain we have verified as theirs. We never guess addresses. A person approves each message before it is sent, we do not send to the same provider twice in a short period, and a provider that asks us to stop is never contacted again. Each message leads with something usable, not with a request.</P>
        </Block>

        <Block title="Campus ambassadors">
          <P>Students can apply to share Providia on campus. Ambassadors are approved by a person, get approved messaging and their own tracked links, and see only aggregate results for their own links: how many people joined and became active, with every number under five hidden so no individual can be identified. An ambassador never sees who joined. Rewards, where there are any, follow real use, never sign-ups alone.</P>
          <P>
            Signed in, you can apply from <Link href="/partners/ambassador">the ambassador page</Link>.
          </P>
        </Block>

        <Block title="Get a key">
          <P>
            A key is optional. Without one, a widget works anonymously with a lower rate limit. With one, loads are counted for you and you can set the sites allowed to frame it. To request a key, <Link href="/contact">contact us</Link> from an address on your institution&rsquo;s own domain.
          </P>
        </Block>
      </SimplePage>
    </>
  );
}
