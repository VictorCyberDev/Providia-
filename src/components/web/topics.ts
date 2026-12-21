import { countryName, type Opportunity } from "@/data";
import { daysLeft } from "@/components/opportunity/DeadlineChip";

/**
 * Topic hubs (/scholarships/for/<slug>): the global searches applicants make ("international scholarships",
 * "fully funded masters", "PhD funding"). Country-specific pages remain separate. Each hub has its own intro and FAQs so it
 * isn't a thin list, and lists only open, checked listings.
 */
export interface Topic {
  slug: string;
  /** H1 and the page title (the cycle is added automatically). */
  title: string;
  description: string;
  intro: string[];
  filter: (o: Opportunity) => boolean;
  faqs: Array<{ q: string; a: string }>;
  related: string[];
}

const openToNigerians = (o: Opportunity) => o.eligibility.countries === "any" || o.eligibility.countries.includes("NG") || o.country === "NG";
const openToInternationalApplicants = (o: Opportunity) => {
  const countries = o.eligibility.countries;
  const nationalities = o.eligibility.nationalities ?? (Array.isArray(countries) ? countries : []);
  const host = countryName(o.country).toLowerCase();
  if (countries === "any" || o.eligibility.scope === "worldwide") return true;
  if (Array.isArray(nationalities) && nationalities.some((code) => code !== o.country)) return true;
  const note = (o.eligibility.note ?? "").toLowerCase();
  const foreignSignal = /(international|foreign national|worldwide|global|african country|sub-saharan|eligible countries|nationals and permanent residents|nationals of|nationality and residence)/.test(note);
  return foreignSignal && (!host || host === "several countries" || !note.includes(host));
};
const openToAllNationalities = (o: Opportunity) => o.eligibility.countries === "any" || o.eligibility.scope === "worldwide";
const doctoralFunding = (o: Opportunity) => /phd|doctoral|doctorate|postdoctoral|studentship|research fellowship/i.test(`${o.title} ${o.summary} ${o.type ?? ""}`);
const field = (f: string) => (o: Opportunity) => o.fields.includes(f as Opportunity["fields"][number]);

const FEES = {
  q: "Do I have to pay to apply?",
  a: "No. Genuine scholarships don't charge application, processing or 'release' fees. Every listing on Providia is checked for this, and anything asking for money is left out. If someone asks you to pay, check the offer with our free scam checker first.",
};
const CHECKED = {
  q: "How do you know these scholarships are real?",
  a: "Each listing links to the provider's own page, and we check the deadline, eligibility and what winners get there before publishing. Listings whose deadline has passed are left out of these lists. Always read the official page before you apply, because providers can change details.",
};

export const TOPICS: Topic[] = [
  {
    slug: "international-students",
    title: "Scholarships for international students",
    description: "Explore current scholarships and education funding for applicants from different countries, with eligibility, destinations, funding terms and official application links.",
    intro: [
      "Find scholarships and education awards designed for international applicants. Eligibility is different for every programme: some welcome applicants worldwide, while others restrict applications by citizenship, residence or region.",
      "Compare the host country, degree level, subject, funding components and deadline before you invest time in an application. Providia links each listing to its official provider source.",
    ],
    filter: openToInternationalApplicants,
    faqs: [
      FEES,
      { q: "Can I apply from any country?", a: "Not automatically. Some awards accept applicants worldwide; others are limited by nationality, current residence, region or the country where you earned your previous degree. Check the eligibility section of each opportunity." },
      { q: "Does international student mean fully funded?", a: "No. International eligibility and funding coverage are separate. An award may be open to international applicants but cover only tuition, a partial fee reduction or a stipend." },
      CHECKED,
    ],
    related: ["open-to-all-nationalities", "fully-funded", "study-abroad", "phd-funding"],
  },
  {
    slug: "open-to-all-nationalities",
    title: "Scholarships open to all nationalities",
    description: "Find scholarships whose published eligibility rules allow applicants of any nationality, with official sources and current application deadlines.",
    intro: [
      "This collection is reserved for programmes whose recorded eligibility says applicants of any nationality may apply. Worldwide eligibility does not remove academic, age, residency, experience or programme-specific requirements.",
      "Always check the official call for exclusions, residence rules and any country-specific application route before applying.",
    ],
    filter: openToAllNationalities,
    faqs: [
      FEES,
      { q: "Does open to all nationalities mean everyone qualifies?", a: "No. It means citizenship is not restricted in the published rule. Applicants must still meet the programme's academic, professional, age, language, residency and other requirements." },
      { q: "Are these all fully funded?", a: "No. Nationality eligibility and funding coverage are separate. Review the award components on each programme page." },
      CHECKED,
    ],
    related: ["international-students", "fully-funded", "study-abroad"],
  },
  {
    slug: "nigerian-students",
    title: "Scholarships for Nigerian students",
    description: "Open scholarships Nigerians can apply for right now, at home and abroad: undergraduate, masters, PhD and secondary school, each with the date we last checked it against the official page.",
    intro: [
      "Every opportunity on this page accepts applicants from Nigeria: awards run by Nigerian companies, foundations and state governments, and international scholarships open to Nigerian citizens.",
      "Listings are sorted by deadline, so the ones closing soonest come first. Each links to the official page, where you apply directly and for free.",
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
      "Requirements differ by country and provider. Some awards require an admission offer, proof of enrolment or a recent academic transcript; others accept applicants before admission. Check each listing before you start.",
    ],
    filter: (o) => o.levels.includes("undergraduate"),
    faqs: [
      FEES,
      { q: "Can 100 level students apply?", a: "Some schemes accept students in their first year, while some awards require completed semesters or an academic transcript. The eligibility section of each listing says which levels can apply." },
      { q: "What CGPA do I need?", a: "There is no universal GPA or CGPA threshold. Providers use different grading systems and minimums; compare your record with the exact scale and conversion instructions in the official call." },
      CHECKED,
    ],
    related: ["secondary-school", "engineering", "fully-funded", "closing-soon"],
  },
  {
    slug: "masters-and-phd",
    title: "Masters and PhD scholarships",
    description: "Masters and PhD scholarships, fully and partly funded, from providers around the world, with deadlines and requirements from official pages.",
    intro: [
      "Funding for postgraduate study: masters degrees, PhDs and research fellowships, in many countries.",
      "Postgraduate awards often need a research proposal or statement of purpose, academic references and sometimes an admission offer first. Start early: the strongest applications take weeks.",
    ],
    filter: (o) => o.levels.includes("postgraduate"),
    faqs: [
      FEES,
      { q: "Do I need an admission offer before applying?", a: "Some programmes require an offer before you apply for funding; others let you apply for admission and funding in parallel, or apply before choosing a host institution. Follow the sequence stated by the provider." },
      { q: "Do I need IELTS?", a: "Many UK and European universities accept a letter confirming your degree was taught in English, but some scholarships require IELTS or TOEFL. Check the official page for the exact rule." },
      CHECKED,
    ],
    related: ["fully-funded", "international-students", "study-abroad", "phd-funding"],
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
    related: ["undergraduate", "international-students", "closing-soon"],
  },
  {
    slug: "fully-funded",
    title: "Fully funded scholarships",
    description: "Explore awards classified as fully funded from their published terms. Compare tuition, living allowance, travel, insurance and other benefits, plus each programme’s nationality and residency rules.",
    intro: [
      "Funding packages differ. A full award may cover tuition, a living allowance, travel, insurance or other costs; Providia separates the components where the provider states them.",
      "Do not assume that every cost is included. Check the official terms for dependants, visa fees, deposits, accommodation and any personal contribution before applying.",
    ],
    filter: (o) => o.funding === "full",
    faqs: [
      FEES,
      { q: "What does 'fully funded' cover?", a: "Usually tuition fees plus a living allowance, and often travel and visa costs. It doesn't always include things like dependants' costs or a laptop, so read what winners get on each listing." },
      CHECKED,
    ],
    related: ["masters-and-phd", "study-abroad", "international-students"],
  },
  {
    slug: "study-abroad",
    title: "Scholarships to study abroad",
    description: "Explore international scholarships and study-abroad funding across destinations worldwide. Compare applicant eligibility, host country, award coverage and official deadlines.",
    intro: ["Explore scholarships for cross-border study and international education. These programmes may be open worldwide or to a defined group of nationalities; each listing explains the eligibility rules and destination.", "Choose your nationality and intended study destination in the main scholarship directory to narrow the results to programmes that fit your circumstances."],
    filter: openToInternationalApplicants,
    faqs: [FEES, { q: "Do scholarships pay for the visa?", a: "Some do, especially government schemes. Many university scholarships only cover tuition, so check what winners get and plan for visa fees and proof of funds." }, CHECKED],
    related: ["international-students", "open-to-all-nationalities", "fully-funded"],
  },
  {
    slug: "phd-funding",
    title: "PhD scholarships and doctoral funding",
    description: "Find doctoral scholarships, PhD studentships and research fellowships, with funding details, eligibility, host institutions and official application routes.",
    intro: [
      "Explore doctoral funding and research opportunities for prospective PhD candidates and researchers. Listings may include tuition scholarships, salaried studentships, doctoral fellowships and research funding.",
      "Compare stipend, tuition coverage, research costs, supervisor or project requirements, nationality restrictions and the application deadline. A funded PhD position is not always the same as a scholarship.",
    ],
    filter: doctoralFunding,
    faqs: [
      FEES,
      { q: "Are PhD studentships and PhD scholarships the same?", a: "Not always. A studentship may be an employment or stipend-funded research position, while a scholarship may cover tuition or provide a living allowance. Check the official funding and employment terms." },
      { q: "Can international applicants apply for every PhD studentship?", a: "No. Some positions accept international applicants, while others limit fee coverage, residency or work eligibility. Check the exact terms and whether overseas tuition is covered." },
      CHECKED,
    ],
    related: ["international-students", "fully-funded", "masters-and-phd"],
  },
  {
    slug: "closing-soon",
    title: "Scholarships closing soon",
    description: "Scholarships and opportunities with deadlines in the next two weeks. Apply before they close.",
    intro: ["Everything here closes within 14 days. If one fits, open the official page today: many portals slow down on the last day."],
    filter: (o) => daysLeft(o.deadline) <= 14,
    faqs: [FEES, { q: "Can I still apply on the deadline day?", a: "Usually, but deadlines often have a specific time and time zone. Check the provider’s local cut-off and aim to submit at least 48 hours early." }, CHECKED],
    related: ["new", "international-students", "undergraduate"],
  },
  {
    slug: "new",
    title: "New scholarships this week",
    description: "Scholarships and opportunities added to Providia in the last seven days, checked against their official pages.",
    intro: ["Listings added in the last seven days. New ones are added once their official page confirms them."],
    filter: (o) => o.badges.includes("new"),
    faqs: [FEES, CHECKED],
    related: ["closing-soon", "international-students", "open-to-all-nationalities"],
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
    related: ["international-students", "undergraduate", "masters-and-phd"],
  })),
];

export const topicBySlug = (slug: string) => TOPICS.find((t) => t.slug === slug);

/** "2026/2027" style cycle for titles: from September the next academic year is the one people search for. */
export function cycle(date = new Date()) {
  const y = date.getUTCFullYear();
  return date.getUTCMonth() >= 7 ? `${y}/${y + 1}` : `${y - 1}/${y}`;
}
