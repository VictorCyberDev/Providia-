/**
 * Where the collector looks. Feeds are only used to DISCOVER; every listing is confirmed on its official page.
 * Add a site by adding its WordPress feed (most opportunity sites run WordPress: https://site/feed/).
 */
export const FEEDS: Array<{ source: string; url: string; pages?: number }> = [
  { source: "opportunitydesk.org", url: "https://opportunitydesk.org/category/fellowships-and-scholarships/feed/", pages: 3 },
  { source: "opportunitydesk.org", url: "https://opportunitydesk.org/feed/", pages: 3 },
  { source: "opportunitiesforafricans.com", url: "https://www.opportunitiesforafricans.com/category/scholarships/feed/", pages: 3 },
  { source: "opportunitiesforafricans.com", url: "https://www.opportunitiesforafricans.com/feed/", pages: 3 },
  { source: "scholarsworld.ng", url: "https://scholarsworld.ng/feed/", pages: 3 },
  { source: "opportunitiescorners.com", url: "https://opportunitiescorners.com/feed/", pages: 2 },
  { source: "opportunitiesforyouth.org", url: "https://opportunitiesforyouth.org/feed/", pages: 2 },
  { source: "scholarshipregion.com", url: "https://scholarshipregion.com/feed/", pages: 2 },
  { source: "studyabroadnations.com", url: "https://studyabroadnations.com/feed/", pages: 2 },
  { source: "afterschoolafrica.com", url: "https://www.afterschoolafrica.com/feed/", pages: 2 },
  { source: "scholars4dev.com", url: "https://www.scholars4dev.com/feed/", pages: 2 },
  { source: "globalsouthopportunities.com", url: "https://www.globalsouthopportunities.com/feed/", pages: 2 },
  { source: "youthopportunitieshub.com", url: "https://youthopportunitieshub.com/feed/", pages: 1 },
  { source: "myschoolgist.com", url: "https://myschoolgist.com/ng/category/scholarship/feed/", pages: 2 },
];

/** Words in a post title that mean it isn't a single opportunity (roundups, news, results, how-tos). */
export const SKIP_TITLE = /\b(\d+\s+(best|top)|top\s+\d+|list of|how to|tips|result|shortlist|winners?|announced winners|past questions|news|webinar recap|interview questions|sample|essay examples?|jobs?|vacanc(y|ies)|recruitment|hiring|job openings?|cabin crew|salary)\b/i;

/** Posts whose title mentions these are checked first: they're the most likely to be open to Nigerians. */
export const PRIORITY_TITLE = /\b(nigeria|nigerians?|africa|africans?|international students?|developing countries|global south|commonwealth|fully funded|undergraduate|masters|phd)\b/i;
