import type { Opportunity } from "@/data";
import { currentUtcDay, acceptsApplicantCountry } from "@/lib/search/open-inventory";
import { kindOfOpportunity, taxonomyForKind } from "@/lib/search/taxonomy";

/**
 * Topic hubs (/scholarships/for/<slug>): the searches students actually make ("scholarships for Nigerian
 * students", "fully funded masters", "engineering scholarships"). Each has its own intro and FAQs so it
 * isn't a thin list, and lists only open, checked listings.
 */
export interface Topic {
  slug: string;
  /** H1 and the page title (the cycle is added automatically). */
  title: string;
  description: string;
  intro: string[];
  filter: (o: Opportunity, asOf?: string) => boolean;
  faqs: Array<{ q: string; a: string }>;
  related: string[];
}

const openToNigerians = (o: Opportunity) => acceptsApplicantCountry(o, "NG");
const scholarshipKind = (o: Opportunity) => taxonomyForKind(kindOfOpportunity(o)) === "scholarships";
const field = (f: string) => (o: Opportunity) => o.fields.includes(f as Opportunity["fields"][number]);

const FEES = {
  q: "Do I have to pay to apply?",
  a: "Providia does not charge to open an official application link. Treat requests for award ‘release’ or processing payments as warning signs. Some universities charge a separate admission application fee. Confirm any fee on the institution’s official site before paying.",
};
const CHECKED = {
  q: "How do you know these scholarships are real?",
  a: "Use the official source link on each listing to confirm the deadline, eligibility and funding. If a detail is unconfirmed or the provider changes the rules, go by the current official page.",
};

export const TOPICS: Topic[] = [
  {
    slug: "nigerian-students",
    title: "Scholarships for Nigerian students",
    description: "Open scholarships Nigerians can apply for right now, at home and abroad: undergraduate, masters, PhD and secondary school, each with the date we last checked it against the official page.",
    intro: [
      "Every opportunity on this page accepts applicants from Nigeria: awards run by Nigerian companies, foundations and state governments, and international scholarships open to Nigerian citizens.",
      "Listings are sorted by deadline, so the ones closing soonest come first. Apply directly on the official site and verify any separate university admission fees there.",
    ],
    filter: openToNigerians,
    faqs: [
      FEES,
      { q: "When do most Nigerian scholarships open?", a: "Many company schemes for undergraduates (for example oil and gas joint-venture scholarships) open between September and January, and many UK and European postgraduate awards open between August and December for study starting the next autumn. New listings are added here as they're announced." },
      { q: "What documents do Nigerian applicants usually need?", a: "Commonly: O'level results (WAEC or NECO), JAMB result or admission letter for undergraduates, transcripts and a CGPA statement for postgraduates, a valid ID or passport, a personal statement and one or two recommendation letters. Each listing shows what that scholarship asks for." },
      CHECKED,
    ],
    related: ["undergraduate", "masters-and-phd", "fully-funded", "closing-soon"],
  },
  {
    slug: "undergraduate",
    title: "Undergraduate scholarships",
    description: "Open undergraduate scholarships and bursaries from providers around the world, from entry level to final year, with deadlines and requirements from official pages.",
    intro: [
      "Scholarships for students starting or already studying a first degree, including awards for 100 level entrants and for students in 200 level and above.",
      "Requirements differ by country and provider. Some Nigerian schemes, for example, ask for a JAMB score, an admission letter and a current CGPA, and some include an aptitude test. Check each listing's requirements before you start.",
    ],
    filter: (o) => o.levels.includes("undergraduate") && scholarshipKind(o),
    faqs: [
      FEES,
      { q: "Can 100 level students apply?", a: "Some schemes accept students in their first year, while many Nigerian company scholarships start from 200 level because they ask for a first-year CGPA. The eligibility section of each listing says which levels can apply." },
      { q: "What CGPA do I need?", a: "It varies. Many schemes ask for a minimum of about 3.0 to 3.5 on a 5-point scale, and some only look at the aptitude test. Where a listing states a minimum grade, it's shown on the card." },
      CHECKED,
    ],
    related: ["nigerian-students", "secondary-school", "engineering", "closing-soon"],
  },
  {
    slug: "masters-and-phd",
    title: "Masters and PhD scholarships",
    description: "Masters and PhD scholarships, fully and partly funded, from providers around the world, with deadlines and requirements from official pages.",
    intro: [
      "Funding for postgraduate study: masters degrees, PhDs and research fellowships, in many countries.",
      "Postgraduate awards often need a research proposal or statement of purpose, academic references and sometimes an admission offer first. Start early: the strongest applications take weeks.",
    ],
    filter: (o) => o.levels.includes("postgraduate") && (scholarshipKind(o) || ["fellowship", "research_opportunity"].includes(kindOfOpportunity(o))),
    faqs: [
      FEES,
      { q: "Do I need an admission offer before applying?", a: "Some scholarships (Chevening, for example) ask you to apply to universities alongside the scholarship, while university scholarships often need an offer or an application number first. Each listing explains the order." },
      { q: "Do I need IELTS?", a: "Many UK and European universities accept a letter confirming your degree was taught in English, but some scholarships require IELTS or TOEFL. Check the official page for the exact rule." },
      CHECKED,
    ],
    related: ["fully-funded", "nigerian-students", "study-abroad", "closing-soon"],
  },
  {
    slug: "secondary-school",
    title: "Scholarships and competitions for secondary school students",
    description: "Scholarships, essay competitions and programmes for secondary school students, with deadlines and requirements from official pages.",
    intro: [
      "Opportunities for students in junior and senior secondary school: scholarships, essay and science competitions, and summer programmes.",
      "Applicants under 18 usually need a parent or guardian to agree, and some programmes ask your school to nominate you.",
    ],
    filter: (o) => o.levels.includes("secondary"),
    faqs: [FEES, { q: "Can my school apply for me?", a: "Some competitions only take entries through schools, and others let students enter directly. The how-to-apply steps on each listing say which." }, CHECKED],
    related: ["undergraduate", "nigerian-students", "closing-soon"],
  },
  {
    slug: "fully-funded",
    title: "Fully funded scholarships",
    description: "Scholarships that state full funding, covering tuition and living costs as each listing describes. Eligibility differs by award, so each listing shows who can apply.",
    intro: [
      "These awards cover tuition and at least your main living costs; many also pay for flights and visas. Exactly what's covered is on each listing.",
      "Fully funded awards are competitive, so a focused personal statement and strong references matter more than anything else.",
    ],
    filter: (o) => o.funding === "full",
    faqs: [
      FEES,
      { q: "What does 'fully funded' cover?", a: "Usually tuition fees plus a living allowance, and often travel and visa costs. It doesn't always include things like dependants' costs or a laptop, so read what winners get on each listing." },
      CHECKED,
    ],
    related: ["masters-and-phd", "study-abroad", "nigerian-students"],
  },
  {
    slug: "study-abroad",
    title: "Scholarships to study abroad",
    description: "Scholarships for Nigerians to study in the UK, USA, Canada, Europe, Asia and elsewhere, each with the date we last checked it against the official page.",
    intro: ["International scholarships that accept applicants from Nigeria, hosted outside the country. Use the level filter to narrow them down."],
    filter: (o) => o.country !== "NG" && openToNigerians(o),
    faqs: [FEES, { q: "Do scholarships pay for the visa?", a: "Some do, especially government schemes. Many university scholarships only cover tuition, so check what winners get and plan for visa fees and proof of funds." }, CHECKED],
    related: ["masters-and-phd", "fully-funded", "undergraduate"],
  },
  {
    slug: "closing-soon",
    title: "Scholarships closing soon",
    description: "Scholarships and opportunities with deadlines in the next two weeks. Apply before they close.",
    intro: ["The live list below covers open applications closing within 14 days. The separate editorial calendar can include dates farther ahead. Check the provider’s deadline and time zone before applying."],
    filter: (o, asOf = currentUtcDay()) => {
      const days = (Date.parse(o.deadline) - Date.parse(asOf)) / 86_400_000;
      return days >= 0 && days <= 14;
    },
    faqs: [FEES, { q: "Can I still apply on the deadline day?", a: "Usually, but deadlines often have a time and time zone (for example 11:59 pm GMT), which can be earlier in Nigeria. Aim to submit at least 48 hours early." }, CHECKED],
    related: ["new", "nigerian-students", "undergraduate"],
  },
  {
    slug: "new",
    title: "New scholarships this week",
    description: "Scholarships and opportunities added to Providia in the last seven days, checked against their official pages.",
    intro: ["Listings added in the last seven days. New ones are added once their official page confirms them."],
    filter: (o) => o.badges.includes("new"),
    faqs: [FEES, CHECKED],
    related: ["closing-soon", "nigerian-students", "fully-funded"],
  },
  ...(
    [
      ["engineering", "Engineering scholarships", "engineering students, including electrical, mechanical, civil, chemical and petroleum engineering"],
      ["medicine", "Medicine and health scholarships", "medical, nursing, pharmacy and public health students"],
      ["computing", "Tech and computer science scholarships", "computer science, software, data and AI students"],
      ["business", "Business and economics scholarships", "business, economics, finance and accounting students"],
      ["law", "Law scholarships", "law students and graduates"],
      ["science", "Science scholarships", "students in the sciences, including biology, chemistry, physics, agriculture and environmental science"],
      ["arts", "Arts and humanities scholarships", "students in the arts, humanities, media and social sciences"],
    ] as const
  ).map(([slug, title, who]) => ({
    slug,
    title,
    description: `Open scholarships for ${who}, with deadlines, eligibility and requirements from official pages.`,
    intro: [`Scholarships that name ${slug === "computing" ? "tech and computing" : slug} as an eligible field, for ${who}. Many general scholarships accept every subject too, so also look at the full list for your level.`],
    filter: field(slug),
    faqs: [FEES, CHECKED],
    related: ["nigerian-students", "undergraduate", "masters-and-phd"],
  })),
];

export const topicBySlug = (slug: string) => TOPICS.find((t) => t.slug === slug);

/** "2026/2027" style cycle for titles: from September the next academic year is the one people search for. */
export function cycle(date = new Date()) {
  const y = date.getUTCFullYear();
  return date.getUTCMonth() >= 7 ? `${y}/${y + 1}` : `${y - 1}/${y}`;
}
