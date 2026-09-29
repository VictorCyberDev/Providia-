/**
 * Evergreen guides (/guides/<slug>). Written for Nigerian students; facts that change each year point to
 * the live lists or official pages instead of being stated here. Update `updated` when a guide changes.
 */
export interface Guide {
  slug: string;
  title: string;
  description: string;
  updated: string;
  readMinutes: number;
  /** Topic hubs to link to inside and under the guide. */
  topics: string[];
  sections: Array<{ heading: string; paras?: string[]; list?: string[]; steps?: string[] }>;
  faqs: Array<{ q: string; a: string }>;
}

export const GUIDES: Guide[] = [
  {
    slug: "how-to-apply-for-scholarships-in-nigeria",
    title: "How to apply for scholarships in Nigeria: a step-by-step guide",
    description: "Where to find real scholarships, what documents to prepare, how to write the application and how to avoid scams, for Nigerian students at every level.",
    updated: "2026-09-29",
    readMinutes: 7,
    topics: ["nigerian-students", "undergraduate", "masters-and-phd", "closing-soon"],
    sections: [
      {
        heading: "1. Know what you're eligible for",
        paras: [
          "Before searching, write down the facts every scholarship will ask about: your level (secondary, 100 level, 300 level, graduate), your course, your current CGPA or O'level grades, your state of origin and your age. Most rejections happen because an applicant didn't meet one basic rule, so match these against each scholarship's eligibility first.",
          "Scholarships fall into a few groups: company schemes (often for undergraduates in specific states or courses), foundation and NGO awards, state government bursaries, university awards, and international scholarships for study abroad.",
        ],
      },
      {
        heading: "2. Find scholarships that are real and open",
        paras: [
          "Use a small number of reliable sources and always open the provider's own website before applying. Blogs and social media posts are useful for discovering opportunities, but details (especially deadlines) are often copied from last year.",
          "On Providia every listing links to its official page and is removed automatically when it closes. You can filter by level and see what each one asks for.",
        ],
      },
      {
        heading: "3. Prepare your documents early",
        list: [
          "O'level result (WAEC or NECO), with the scratch card or a verified copy if asked",
          "JAMB result slip and admission letter (for 100 level applicants)",
          "Student ID card and a recent CGPA statement or transcript (for continuing students)",
          "A valid means of ID: national ID (NIN), international passport or voter's card",
          "State of origin or local government identification letter, for state and company schemes",
          "A passport photograph and a short CV",
          "One or two recommendation letters from lecturers, teachers or employers",
        ],
      },
      {
        heading: "4. Write a personal statement that sounds like you",
        paras: [
          "Most scholarships ask why you deserve the award. The best answers tell one specific story: a problem you noticed, what you did about it and what you learned, then connect it to what you'll do with the scholarship. Avoid general claims such as 'I am passionate about'; show it through what you did.",
          "Read the question carefully and stay within the word limit. Ask a teacher or friend to read it before you submit.",
        ],
      },
      {
        heading: "5. Submit early and keep records",
        steps: [
          "Create the portal account as soon as the scholarship opens",
          "Fill in the form offline first, then paste it in",
          "Upload clear scans (PDF where possible) with sensible file names",
          "Submit at least 48 hours before the deadline, and screenshot or save the confirmation",
          "Watch your email (including spam) for aptitude test or interview invitations",
        ],
      },
      {
        heading: "6. Never pay to apply",
        paras: [
          "Genuine scholarships don't charge application, form, processing or 'release' fees, and they never ask for your ATM card, PIN or bank password. If a message promises a guaranteed award, is urgent, or comes from a free email address, treat it as a scam until you've confirmed it on the provider's official website.",
        ],
      },
    ],
    faqs: [
      { q: "Can I apply for more than one scholarship?", a: "Yes. Apply for every scholarship you're eligible for, but check the rules: some awards can't be held together with another full scholarship." },
      { q: "Do Nigerian scholarships have aptitude tests?", a: "Many company schemes (especially oil and gas joint-venture scholarships) shortlist applicants with a computer-based aptitude test. Practise verbal, numerical and general knowledge questions." },
    ],
  },
  {
    slug: "how-to-write-a-scholarship-personal-statement",
    title: "How to write a scholarship personal statement (with a simple structure)",
    description: "A five-part structure for scholarship essays and personal statements, common mistakes to avoid and how to make yours sound like you.",
    updated: "2026-09-29",
    readMinutes: 6,
    topics: ["masters-and-phd", "fully-funded", "undergraduate"],
    sections: [
      {
        heading: "What reviewers look for",
        paras: [
          "Reviewers read hundreds of statements. They remember applicants who are specific: one real moment, a clear action and a believable plan. They're asking three questions: does this person fit what we fund, will they use the award well, and will they finish?",
        ],
      },
      {
        heading: "A simple five-part structure",
        steps: [
          "Opening moment (2 to 3 sentences): a specific scene from your life connected to what you want to study",
          "What you did about it: one action, what it took and what changed. Numbers help",
          "What you learned: a skill or belief that shifted",
          "Why this scholarship: connect two specific features of the programme to your next step",
          "Close: where this leaves you, and who benefits from your work",
        ],
      },
      {
        heading: "Mistakes that cost applicants",
        list: [
          "Starting with a quotation or 'Since I was a child'",
          "Listing every club and prize instead of explaining one in depth",
          "Repeating the question in the last paragraph",
          "Going over the word limit",
          "Copying a sample from the internet (reviewers notice, and some check)",
          "Using AI to write it for you: AI can help you structure your own story, but the words and experiences must be yours",
        ],
      },
      {
        heading: "Editing checklist",
        list: [
          "Every paragraph answers the question asked",
          "At least one detail only you could have written",
          "No sentence starts with 'I am passionate about'",
          "Names of the scholarship and university are spelled correctly",
          "A second person has read it",
        ],
      },
    ],
    faqs: [
      { q: "How long should a scholarship essay be?", a: "Follow the word limit exactly. If none is given, 500 to 800 words is usual for undergraduate awards and about 1,000 words for postgraduate statements." },
      { q: "Can I reuse the same essay?", a: "Reuse your stories, not the whole essay. Rewrite the 'why this scholarship' part for each application." },
    ],
  },
  {
    slug: "how-to-get-a-recommendation-letter",
    title: "How to ask a lecturer for a recommendation letter (and get a strong one)",
    description: "Who to ask, when to ask, what to send them and how official letterheads and signatures work for Nigerian scholarship applications.",
    updated: "2026-09-29",
    readMinutes: 5,
    topics: ["masters-and-phd", "undergraduate"],
    sections: [
      {
        heading: "Who to ask",
        paras: [
          "Choose someone who knows your work well over someone with a big title who barely knows you. For academic scholarships, a lecturer who taught you in a core course or supervised your project is ideal. For leadership awards, a supervisor from a job, internship or volunteer role works well.",
        ],
      },
      {
        heading: "When and how to ask",
        steps: [
          "Ask at least three to four weeks before the deadline, in person if you can",
          "Tell them the scholarship, the deadline and how the letter is submitted (portal link, email or sealed envelope)",
          "Send a one-page brag sheet: what they taught you, two moments they saw first-hand, and what the scholarship values",
          "Offer a short draft if they ask for one, and let them edit it freely",
          "Send a polite reminder a week before the deadline, and a thank-you afterwards",
        ],
      },
      {
        heading: "Letterheads, signatures and stamps",
        paras: [
          "Many Nigerian and international scholarships expect the letter on the referee's institutional letterhead, signed, and sometimes stamped by the department. Check the scholarship's instructions: some portals send the referee their own upload link, in which case you never see the letter.",
        ],
      },
    ],
    faqs: [
      { q: "Can I write my own recommendation letter?", a: "Only if your referee asks you to prepare a draft, and they must read, edit, approve and sign it themselves. Submitting a letter your referee hasn't approved is dishonest and can get you disqualified." },
    ],
  },
  {
    slug: "how-to-spot-scholarship-scams",
    title: "How to spot a scholarship scam in Nigeria",
    description: "The warning signs of fake scholarships: fees, urgency, guarantees, free email addresses and requests for bank details, and how to check an offer.",
    updated: "2026-09-29",
    readMinutes: 4,
    topics: ["nigerian-students"],
    sections: [
      {
        heading: "The warning signs",
        list: [
          "You're asked to pay: an application, form, processing, 'release' or 'clearance' fee",
          "You're asked for your ATM card number, PIN, BVN or bank password",
          "The award is 'guaranteed', or you 'won' a scholarship you never applied for",
          "It's urgent: 'pay within 24 hours or lose your slot'",
          "Messages come from a Gmail or Yahoo address, or only through WhatsApp or Telegram",
          "The website address is slightly different from the real organisation's",
        ],
      },
      {
        heading: "How to check an offer",
        steps: [
          "Find the organisation's official website yourself (don't use links in the message)",
          "Look for the scholarship on that website, with the same dates and details",
          "Contact the organisation using details from its own website",
          "Paste the message into Providia's free scam checker to see which warning signs it has",
        ],
      },
    ],
    faqs: [
      { q: "Are there any genuine scholarships that charge fees?", a: "Some study-abroad applications involve fees paid to universities or testing bodies (for example IELTS), but a scholarship itself shouldn't charge you to apply or to receive the money. If in doubt, confirm on the official website." },
    ],
  },
  {
    slug: "nigerian-cgpa-grading-system",
    title: "Nigerian CGPA and degree classes explained (5-point and 4-point scales)",
    description: "How the Nigerian 5-point CGPA scale maps to degree classes, and what to know when a scholarship asks for a GPA on a 4-point scale.",
    updated: "2026-09-29",
    readMinutes: 4,
    topics: ["masters-and-phd", "study-abroad"],
    sections: [
      {
        heading: "Degree classes on the 5-point scale",
        paras: ["Most Nigerian universities use a 5-point CGPA scale. The usual degree classes are:"],
        list: ["First Class: 4.50 to 5.00", "Second Class Upper (2:1): 3.50 to 4.49", "Second Class Lower (2:2): 2.40 to 3.49", "Third Class: 1.50 to 2.39", "Pass: 1.00 to 1.49"],
      },
      {
        heading: "Converting to a 4-point GPA",
        paras: [
          "There's no single official conversion. Many applicants multiply their CGPA by 4 and divide by 5 as a rough guide, but universities abroad and credential evaluators (such as WES) use their own methods, often grade by grade. Always state your CGPA and the scale it's on (for example 3.85/5.00), and follow the scholarship's instructions if it asks for a conversion.",
          "Polytechnic HND results use class names (Distinction, Upper Credit, Lower Credit, Pass) rather than the university scale.",
        ],
      },
    ],
    faqs: [
      { q: "Is a 2:1 enough for a scholarship abroad?", a: "Many UK and European scholarships ask for at least a Second Class Upper (2:1) or its equivalent. Some accept a 2:2 with strong work experience. Each Providia listing shows a minimum grade where the provider states one." },
    ],
  },
  {
    slug: "scholarship-calendar-nigeria",
    title: "Scholarship calendar: when the big scholarships for Nigerians usually open",
    description: "A month-by-month guide to when major scholarships for Nigerian students usually open, so you can prepare documents before the rush.",
    updated: "2026-09-29",
    readMinutes: 5,
    topics: ["nigerian-students", "undergraduate", "masters-and-phd", "new"],
    sections: [
      {
        heading: "How to use this calendar",
        paras: [
          "Dates move every year, so treat these as 'usually around' and confirm on the official website. When a scholarship opens, it appears on Providia's lists once we've checked the official page.",
        ],
      },
      {
        heading: "August to December",
        list: [
          "UK postgraduate awards such as Chevening usually open around August",
          "Many European and UK university scholarships for the next academic year open between September and December",
          "Nigerian company schemes for undergraduates, including several oil and gas joint-venture scholarships, often open between September and January",
          "The Federal Government's Bilateral Education Agreement (BEA) scholarships have usually been advertised between November and January",
        ],
      },
      {
        heading: "January to April",
        list: [
          "Türkiye Scholarships usually open in January and February",
          "The Tony Elumelu Foundation Entrepreneurship Programme has usually opened early in the year",
          "Many US and Canadian university awards close for autumn entry",
        ],
      },
      {
        heading: "May to July",
        list: ["Summer schools, fellowships and competitions for the next academic year", "Some state government bursaries and scholarship schemes"],
      },
    ],
    faqs: [
      { q: "How do I hear when a scholarship opens?", a: "Save scholarships on Providia to track their deadlines in the app, and check 'New this week', which is updated every day." },
    ],
  },
  {
    slug: "documents-for-scholarship-applications",
    title: "Documents you need for scholarship applications in Nigeria (checklist)",
    description: "A checklist of the documents Nigerian scholarships usually ask for, from WAEC and JAMB results to transcripts, ID, passports and references.",
    updated: "2026-09-29",
    readMinutes: 4,
    topics: ["nigerian-students", "undergraduate", "study-abroad"],
    sections: [
      {
        heading: "For undergraduate scholarships in Nigeria",
        list: ["WAEC or NECO result", "JAMB result slip", "Admission letter", "Student ID card", "Latest CGPA statement or result slip", "State of origin or local government identification letter", "Passport photograph", "National ID (NIN) slip"],
      },
      {
        heading: "For postgraduate and study-abroad scholarships",
        list: ["Degree certificate or statement of result", "Official transcript (order early: some universities take weeks)", "International passport", "English test result or a letter confirming English was your medium of instruction", "CV", "Personal statement or statement of purpose", "Two or three recommendation letters", "Research proposal (for research degrees)", "NYSC certificate or exemption letter, where asked"],
      },
      {
        heading: "Tips",
        list: ["Scan documents as clear PDFs and name them sensibly", "Keep certified copies ready: some schemes ask for them at interview", "Check expiry dates on your passport early"],
      },
    ],
    faqs: [{ q: "How long does it take to get a transcript?", a: "It varies by university, from a few days to several weeks. Request it as soon as you decide to apply." }],
  },
];

export const guideBySlug = (slug: string) => GUIDES.find((g) => g.slug === slug);
