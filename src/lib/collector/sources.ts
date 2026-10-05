/**
 * Where the collector looks. Feeds are only used to DISCOVER; every listing is confirmed on its official page.
 * Add a site by adding its WordPress feed (most opportunity sites run WordPress: https://site/feed/).
 */
export const FEEDS: Array<{ source: string; url: string; pages?: number }> = [
  // Nigeria-first
  { source: "icanstudent.com", url: "https://www.icanstudent.com/feed/", pages: 6 },
  { source: "scholarsworld.ng", url: "https://scholarsworld.ng/feed/", pages: 4 },
  { source: "nigerianscholars.com", url: "https://www.nigerianscholars.com/feed/", pages: 3 },
  { source: "myschoolgist.com", url: "https://myschoolgist.com/ng/category/scholarship/feed/", pages: 2 },
  // Africa-wide
  { source: "opportunitiesforafricans.com", url: "https://www.opportunitiesforafricans.com/category/scholarships/feed/", pages: 6 },
  { source: "opportunitiesforafricans.com", url: "https://www.opportunitiesforafricans.com/category/fellowships/feed/", pages: 4 },
  { source: "opportunitiesforafricans.com", url: "https://www.opportunitiesforafricans.com/category/internships/feed/", pages: 3 },
  { source: "opportunitiesforafricans.com", url: "https://www.opportunitiesforafricans.com/feed/", pages: 4 },
  { source: "youthhubafrica.org", url: "https://www.youthhubafrica.org/feed/", pages: 3 },
  { source: "afterschoolafrica.com", url: "https://www.afterschoolafrica.com/feed/", pages: 2 },
  { source: "opportunitiesforyoungkenyans.co.ke", url: "https://www.opportunitiesforyoungkenyans.co.ke/feed/", pages: 2 },
  // Global, filtered to what Nigerians can apply for
  { source: "opportunitydesk.org", url: "https://opportunitydesk.org/category/fellowships-and-scholarships/feed/", pages: 6 },
  { source: "opportunitydesk.org", url: "https://opportunitydesk.org/category/internships/feed/", pages: 3 },
  { source: "opportunitydesk.org", url: "https://opportunitydesk.org/feed/", pages: 4 },
  { source: "opportunitiescircle.com", url: "https://www.opportunitiescircle.com/feed/", pages: 4 },
  { source: "scholarshiproar.com", url: "https://www.scholarshiproar.com/feed/", pages: 3 },
  { source: "opportunitiescorners.com", url: "https://opportunitiescorners.com/feed/", pages: 3 },
  { source: "opportunitiesforyouth.org", url: "https://opportunitiesforyouth.org/feed/", pages: 3 },
  { source: "scholarshipregion.com", url: "https://scholarshipregion.com/feed/", pages: 2 },
  { source: "studyabroadnations.com", url: "https://studyabroadnations.com/feed/", pages: 3 },
  { source: "scholars4dev.com", url: "https://www.scholars4dev.com/feed/", pages: 2 },
  { source: "globalsouthopportunities.com", url: "https://www.globalsouthopportunities.com/feed/", pages: 3 },
  { source: "youthopportunitieshub.com", url: "https://youthopportunitieshub.com/feed/", pages: 2 },
];

/**
 * Groq web searches (twice a day, rotating) for places without feeds, such as LinkedIn and X posts.
 * Each costs a good share of a day's free Groq tokens, so they're kept few.
 */
export const SEARCHES = [
  "scholarships open to Nigerian students announced in the last 7 days, with application deadlines",
  "LinkedIn posts announcing new scholarships or fellowships open to Nigerians this week",
  "new fully funded masters or PhD scholarships for Africans announced this week",
  "Nigerian company, foundation or state government scholarships opened this month",
  "essay competitions, hackathons and awards open to Nigerian students opened this month",
  "graduate trainee programmes and internships in Nigeria opened this week",
];

/** Words in a post title that mean it isn't a single opportunity (roundups, news, results, how-tos). */
export const SKIP_TITLE = /\b(\d+\s+(best|top)|top\s+\d+|list of|how to|tips|result|shortlist|winners?|announced winners|past questions|news|webinar recap|interview questions|sample|essay examples?|jobs?|vacanc(y|ies)|recruitment|hiring|job openings?|cabin crew|salary)\b/i;

/** Posts whose title mentions these are checked first: they're the most likely to be open to Nigerians. */
export const PRIORITY_TITLE = /\b(nigeria|nigerians?|africa|africans?|international students?|developing countries|global south|commonwealth|fully funded|undergraduate|masters|phd)\b/i;
