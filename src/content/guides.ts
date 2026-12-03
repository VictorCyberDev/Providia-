import { GUIDES_2027 } from "./guides-2027";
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
  /** Research status and decision facts; never inferred from a year in a URL. */
  status?: "open" | "closed" | "preparing" | "varies" | "informational";
  statusText?: string;
  primaryAction?: string;
  /** Free next action that is available without an account. */
  publicAction?: { href: "/check" | "/tools/scholarship-recommendation-letter"; label: string };
  featuredOpportunitySlugs?: string[];
  facts?: Array<{ label: string; value: string }>;
  sources?: Array<{ label: string; url: string }>;
  sections: Array<{ heading: string; paras?: string[]; list?: string[]; steps?: string[]; table?: { headers: string[]; rows: string[][] }; programmeExamples?: Array<{ slug: string; label: string; decision: string }> }>;
  faqs: Array<{ q: string; a: string }>;
}

export const GUIDES: Guide[] = [
  ...GUIDES_2027,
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
          "Reviewers often read many statements in a row. Specific ones stand out:  one real moment, a clear action and a believable plan. They're asking three questions: does this person fit what we fund, will they use the award well, and will they finish?",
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
    title: "How to check if a scholarship is legit in Nigeria",
    description: "The warning signs of fake scholarships: fees, urgency, guarantees, free email addresses and requests for bank details, and how to check an offer.",
    updated: "2026-12-03",
    publicAction: { href: "/check", label: "Check a scholarship with Scam Shield" },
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
          "Use Providia's free checker to review warning signs. Remove account or identity details before pasting a message; a checker cannot confirm an award by itself.",
        ],
      },
    ],
    faqs: [
      { q: "Are there any genuine scholarships that charge fees?", a: "Some study-abroad applications involve fees paid to universities or testing bodies (for example IELTS), but a scholarship itself shouldn't charge you to apply or to receive the money. If in doubt, confirm on the official website." },
    ],
  },
  {
    slug: "nigerian-cgpa-grading-system",
    title: "Nigerian CGPA, degree classes and master's grading explained",
    description: "Understand Nigerian undergraduate CGPA, how master's grading differs by university programme, and what to report when a scholarship asks for GPA.",
    updated: "2026-12-03",
    readMinutes: 5,
    topics: ["masters-and-phd", "study-abroad"],
    sources: [
      { label: "University of Lagos: Master of Information Technology graduation requirements", url: "https://spgs.unilag.edu.ng/?programmes=master-of-information-technology-mit" },
      { label: "FUTO: 2026/27 postgraduate admissions and PhD entry thresholds", url: "https://futo.edu.ng/news/postgraduate-admissions-for-2026-2027-academic-session" },
    ],
    sections: [
      {
        heading: "How master's degrees are graded in Nigeria",
        paras: [
          "For a master's degree, check the rules for your exact programme. Undergraduate degree classes, master's award classifications and thresholds for entry to a PhD are not the same thing.",
          "For example, the University of Lagos Master of Information Technology publishes a Distinction threshold of 4.50 or higher, with other graduation requirements. FUTO's 2026/27 postgraduate admissions notice gives a master's threshold of 3.50/5.00 or 3.00/4.00 for its PhD applicants. That is an admissions rule, not a national conversion formula or a classification table.",
        ],
      },
      {
        heading: "Degree classes on the 5-point scale",
        paras: ["The five-point scale used by many Nigerian undergraduate programmes commonly has the following bands. Use the scale and class on your own transcript if your university differs:"],
        list: ["First Class: 4.50 to 5.00", "Second Class Upper (2:1): 3.50 to 4.49", "Second Class Lower (2:2): 2.40 to 3.49", "Third Class: 1.50 to 2.39", "Pass: 1.00 to 1.49"],
      },
      {
        heading: "Converting to a 4-point GPA",
        paras: [
          "There is no universal conversion from a Nigerian five-point CGPA to a four-point GPA. Report your grade and scale as shown on your transcript (for example, 3.85/5.00). If the funder specifies a conversion method or credential evaluator, follow that instruction. Do not use a linear conversion as an official grade.",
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
      { q: "How do I hear when a scholarship opens?", a: "Save scholarships on Providia to track their deadlines in the app, and check 'New this week' for listings added in the last seven days." },
    ],
  },
  {
    slug: "documents-for-scholarship-applications",
    title: "Documents you need for scholarship applications in Nigeria (checklist)",
    description: "A checklist of the documents Nigerian scholarships usually ask for, from WAEC and JAMB results to transcripts, ID, passports and references.",
    updated: "2026-12-03",
    publicAction: { href: "/tools/scholarship-recommendation-letter", label: "Prepare a free referee request" },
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
        heading: "Before you upload anything",
        paras: ["Treat these lists as preparation, not a universal application requirement. Check the official portal for your current cycle. Submit identity documents only through a verified provider portal when the programme requires them."],
        list: ["Scan documents as clear PDFs and name them sensibly", "Keep certified copies ready: some schemes ask for them at interview", "Check expiry dates on your passport early"],
      },
    ],
    faqs: [{ q: "How long does it take to get a transcript?", a: "It varies by university, from a few days to several weeks. Request it as soon as you decide to apply." }],
  },
  {
    slug: "fully-funded-scholarships-abroad-for-nigerian-students",
    title: "Fully funded scholarships abroad for Nigerian students: how to find and win one",
    description: "The main kinds of fully funded scholarships open to Nigerians, what “fully funded” really covers, how to plan a year ahead and what makes an application stand out.",
    updated: "2026-12-03",
    sources: [
      { label: "KAUST: what the graduate fellowship covers", url: "https://admissions.kaust.edu.sa/fees-funding" },
      { label: "EPFL: fellowship coverage and application rules", url: "https://www.epfl.ch/education/master/master-excellence-fellowships/how-to-apply/" },
      { label: "Radboud University: coverage and costs not included", url: "https://www.ru.nl/en/education/scholarships/radboud-scholarship-programme" },
    ],
    readMinutes: 8,
    topics: ["fully-funded", "study-abroad", "masters-and-phd", "nigerian-students"],
    sections: [
      {
        heading: "What “fully funded” usually means",
        paras: [
          "A fully funded scholarship pays your tuition and gives you money to live on (a stipend) for the length of the course. Many also pay a return flight, visa fees and health insurance, but not all do, so read the “what you get” section of each award carefully.",
          "A partial award may reduce tuition or offer a fixed contribution. Estimate rent and basic living costs separately and check whether the provider lets you combine awards. A reserved room does not necessarily mean free housing.",
        ],
      },
      {
        heading: "Compare three graduate funding models",
        paras: ["These examples show what to budget for, not which awards are open. Confirm the current cycle, your eligibility and any conditions with the provider before you apply."],
        programmeExamples: [
          { slug: "kaust-fellowship-fall", label: "KAUST Fellowship (Saudi Arabia)", decision: "Full funding model: the fellowship includes tuition and a stipend. Check the terms for housing and any existing sponsorship before comparing costs." },
          { slug: "epfl-excellence-fellowships", label: "EPFL Master Excellence Fellowships (Switzerland)", decision: "Fixed award model: the fellowship pays a semester allowance; students are still responsible for tuition and rent, even if a room is reserved." },
          { slug: "radboud-scholarship-programme", label: "Radboud Scholarship Programme (Netherlands)", decision: "Partial tuition model: the scholarship reduces tuition and covers some immigration and insurance costs, but does not cover living expenses." },
        ],
      },
      {
        heading: "The main kinds open to Nigerians",
        list: [
          "Government scholarships from the country you'd study in, such as the UK's Chevening and Commonwealth scholarships, Germany's DAAD awards, Hungary's Stipendium Hungaricum, Japan's MEXT, Türkiye Burslari, and the EU's Erasmus Mundus joint master's degrees",
          "University scholarships offered by the university itself, often automatically considered when you apply for admission, sometimes with a separate form",
          "Foundation and company awards, for example the Mastercard Foundation Scholars Program at partner universities, and awards for specific fields such as health, energy or engineering",
          "Research funding for PhDs: a funded PhD place usually comes from a supervisor's grant, a research council or a doctoral school, and you apply by contacting supervisors and applying for the place",
        ],
        paras: [
          "Each programme sets its own rules and dates every year, so use the live lists on Providia, which link to each official page and drop closed awards automatically, rather than dates copied into blog posts. The main groups are:",
        ],
      },
      {
        heading: "Plan about a year ahead",
        steps: [
          "12 months before: choose 5 to 10 courses and the scholarships attached to them. Note each one's eligibility (degree class, work experience, age, field) and deadline.",
          "10 months before: book an English test if needed (IELTS, TOEFL or Duolingo, depending on what the university accepts) and order transcripts. Some Nigerian universities take weeks to send them.",
          "9 months before: ask two or three referees early, and give them your CV and what you want them to highlight.",
          "8 months before: write your statement of purpose. Draft, get feedback, rewrite. Tailor it to each award's own criteria.",
          "6 to 8 months before: submit university applications first if the scholarship needs an admission offer, then the scholarship forms.",
          "After submitting: prepare for interviews. Many government awards interview shortlisted candidates.",
        ],
      },
      {
        heading: "What makes an application stand out",
        paras: [
          "Selection panels for competitive awards look for three things: strong academic results, evidence that you've already made a difference (leadership, community work, research, or results at work), and a clear plan for how the degree will help you contribute when you return or in your field.",
          "Be specific. “I led a team of 12 volunteers that tutored 40 secondary school students; 31 passed WAEC mathematics” is far stronger than “I am passionate about education”. Show the result, then link it to the course and your plan.",
          "Read the award's own wording. If it asks about leadership and networking, give one clear example of each. Panels score against their criteria, so answer the question they actually asked.",
        ],
      },
      {
        heading: "Common reasons good applicants are rejected",
        list: [
          "Missing one eligibility rule, such as the required work experience or degree class",
          "A generic statement reused for every award",
          "Late or weak recommendation letters",
          "No admission offer when the award requires one",
          "Applying to very few awards: most successful applicants apply to several",
        ],
      },
      {
        heading: "Watch out for scams",
        paras: [
          "Real scholarships never ask you to pay to apply, to “secure” your award, or for a visa “processing” fee to an agent. If a message promises guaranteed admission or funding, check it with Providia's Scam Shield and only trust the provider's official website.",
        ],
      },
    ],
    faqs: [
      { q: "Can I get a fully funded scholarship with a second class lower?", a: "Some awards ask for a 2:1 or higher, but others look at work experience and impact as well as grades. Read each award's minimum and apply where you meet it; strong experience can make up for a lower class on awards that weigh it." },
      { q: "Do I need IELTS to study abroad from Nigeria?", a: "Not always. Some universities accept a letter confirming your degree was taught in English, and others accept tests like Duolingo. Check each university's English requirement before booking a test." },
      { q: "When should I start applying?", a: "Start about a year before the course begins. Many government scholarships close 8 to 11 months before the start date." },
    ],
  },
  {
    slug: "scholarship-interview-questions",
    title: "Scholarship interview questions and how to answer them",
    description: "The questions scholarship panels ask most, what they're really testing, and how to structure answers that are specific and memorable, with practice tips.",
    updated: "2026-10-05",
    readMinutes: 7,
    topics: ["fully-funded", "undergraduate", "masters-and-phd"],
    sections: [
      {
        heading: "What the panel is really looking for",
        paras: [
          "By the interview stage the panel already believes you're academically able. They want to know who you are, whether your plans are real, and whether you'll represent the award well. Calm, specific, honest answers beat memorised speeches.",
        ],
      },
      {
        heading: "The questions asked most often",
        list: [
          "Tell us about yourself.",
          "Why do you want this scholarship, and why now?",
          "Why this course and this university?",
          "Tell us about a time you led others or solved a problem.",
          "What is your biggest achievement so far?",
          "Describe a failure and what you learned from it.",
          "How will you contribute to your community or field after the course?",
          "Where do you see yourself in five or ten years?",
          "Why should we choose you over other candidates?",
          "Do you have any questions for us?",
        ],
      },
      {
        heading: "A simple structure for every answer",
        steps: [
          "Situation: one sentence on the context (where, when, what the problem was).",
          "Action: what you personally did. Use “I”, not only “we”.",
          "Result: what changed, with a number if you have one.",
          "Link: one sentence connecting it to the award, the course or your plans.",
        ],
        paras: [
          "Aim for about one minute per answer; if the panel wants more, they'll ask a follow-up, which is a good sign. Build each answer like this:",
        ],
      },
      {
        heading: "How to prepare in a week",
        list: [
          "Re-read your application and statement: panels often ask about something you wrote",
          "Prepare five stories you can adapt: leadership, a problem solved, a failure, teamwork, and impact on others",
          "Know the award: its purpose, who funds it and what it expects from scholars",
          "Practise out loud, ideally recorded, and listen back for filler words and vague claims",
          "For online interviews, test your camera, light and connection, and have a backup data plan",
        ],
      },
      {
        heading: "Practise with feedback",
        paras: [
          "Providia's Interview practice asks the questions a panel is likely to ask for the scholarship you choose, lets you answer out loud, and gives feedback on each answer. Free accounts get one practice session a month.",
        ],
      },
      {
        heading: "On the day",
        list: [
          "Join or arrive 10 minutes early",
          "It's fine to pause and think before answering",
          "If you don't know something, say so and explain how you would find out",
          "Close with one or two real questions about the programme or the scholar community",
        ],
      },
    ],
    faqs: [
      { q: "How long is a scholarship interview?", a: "Usually 15 to 45 minutes, with one to five panel members. Some awards use a group interview or a short presentation as well." },
      { q: "What should I wear to a scholarship interview?", a: "Smart, comfortable clothes, as you would for a professional job interview. For online interviews, dress the same way and choose a plain background." },
      { q: "Should I memorise my answers?", a: "Memorise your stories, not your sentences. Knowing the key points lets you answer naturally and adapt to follow-up questions." },
    ],
  },
];

export const guideBySlug = (slug: string) => GUIDES.find((g) => g.slug === slug);
