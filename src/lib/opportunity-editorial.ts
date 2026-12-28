import { countryName, type Opportunity } from "@/data";
import { audienceOf } from "@/data/global";
import { kindOfOpportunity } from "@/lib/search";

export interface EditorialProfile {
  singular: string;
  plural: string;
  taxonomy: string;
  action: string;
  related: string;
  fundingQuestion: string;
}

const PROFILES: Record<string, EditorialProfile> = {
  scholarship: { singular: "scholarship", plural: "scholarships", taxonomy: "scholarships", action: "Apply for this scholarship", related: "Related scholarships and awards", fundingQuestion: "What does the scholarship cover?" },
  bursary: { singular: "bursary", plural: "bursaries", taxonomy: "scholarships", action: "Apply for this bursary", related: "Related bursaries and student awards", fundingQuestion: "What financial support is available?" },
  award: { singular: "award", plural: "awards", taxonomy: "scholarships", action: "Apply for this award", related: "Related awards and opportunities", fundingQuestion: "What does the award provide?" },
  fellowship: { singular: "fellowship", plural: "fellowships", taxonomy: "fellowships", action: "Apply for this fellowship", related: "Related fellowships and programmes", fundingQuestion: "What support does the fellowship provide?" },
  research_opportunity: { singular: "research opportunity", plural: "research opportunities", taxonomy: "fellowships", action: "Apply for this research opportunity", related: "Related research opportunities", fundingQuestion: "What research support is available?" },
  grant: { singular: "grant", plural: "grants", taxonomy: "grants", action: "Apply for this grant", related: "Related grants and funding calls", fundingQuestion: "What costs can the grant support?" },
  competition: { singular: "competition", plural: "competitions", taxonomy: "competitions", action: "Enter this competition", related: "Related competitions and prizes", fundingQuestion: "What prizes or support are offered?" },
  internship: { singular: "internship", plural: "internships", taxonomy: "internships", action: "Apply for this internship", related: "Related internships and placements", fundingQuestion: "Is the internship paid or supported?" },
  graduate_programme: { singular: "graduate programme", plural: "graduate programmes", taxonomy: "internships", action: "Apply to this graduate programme", related: "Related graduate programmes", fundingQuestion: "What does the programme offer?" },
  traineeship: { singular: "traineeship", plural: "traineeships", taxonomy: "internships", action: "Apply for this traineeship", related: "Related traineeships and placements", fundingQuestion: "What training and compensation are offered?" },
  apprenticeship: { singular: "apprenticeship", plural: "apprenticeships", taxonomy: "internships", action: "Apply for this apprenticeship", related: "Related apprenticeships and training", fundingQuestion: "What training and compensation are offered?" },
  accelerator: { singular: "accelerator", plural: "accelerators", taxonomy: "accelerators", action: "Apply to this accelerator", related: "Related accelerators and founder programmes", fundingQuestion: "What capital and support are available?" },
  job: { singular: "job opportunity", plural: "jobs", taxonomy: "opportunities", action: "View the official job application", related: "Related early-career roles", fundingQuestion: "What compensation and benefits are stated?" },
  exchange: { singular: "exchange programme", plural: "exchange programmes", taxonomy: "fellowships", action: "Apply for this exchange", related: "Related exchange programmes", fundingQuestion: "What travel or participation support is available?" },
  training: { singular: "training programme", plural: "training programmes", taxonomy: "fellowships", action: "Apply for this training programme", related: "Related training programmes", fundingQuestion: "What training and support are provided?" },
  conference: { singular: "conference opportunity", plural: "conference opportunities", taxonomy: "fellowships", action: "Apply to participate", related: "Related conferences and events", fundingQuestion: "Is participation or travel supported?" },
  other: { singular: "opportunity", plural: "opportunities", taxonomy: "opportunities", action: "View the official opportunity", related: "Related opportunities", fundingQuestion: "What benefits does the opportunity provide?" },
};

export function editorialProfile(opportunity: Opportunity): EditorialProfile {
  const kind = kindOfOpportunity(opportunity);
  return PROFILES[kind] ?? PROFILES.other;
}

export function opportunitySearchTerms(opportunity: Opportunity): string[] {
  const profile = editorialProfile(opportunity);
  const country = opportunity.country && opportunity.country !== "XX" ? countryName(opportunity.country) : "";
  const audience = audienceOf(opportunity);
  const deadlineYear = /^\\d{4}-/.test(opportunity.deadline) ? opportunity.deadline.slice(0, 4) : "";
  return [...new Set([
    opportunity.title,
    opportunity.shortTitle,
    opportunity.provider,
    profile.singular,
    country,
    audience,
    deadlineYear,
    ...opportunity.levels,
    ...opportunity.fields.filter((field) => field !== "any"),
    "eligibility",
    "application deadline",
    "how to apply",
  ].map((term) => term.trim()).filter(Boolean))];
}

export interface PreparationResource { title: string; description: string; href: string; }
const RESOURCES: Record<string, PreparationResource[]> = {
  scholarship: [
    { title: "Scholarship application mastery", description: "Build a stronger application and manage each requirement.", href: "/learn/scholarship-application-mastery" },
    { title: "Personal statements", description: "Plan a clear, evidence-led statement of purpose.", href: "/learn/personal-statements" },
    { title: "Recommendation letters", description: "Prepare referees and request useful academic references.", href: "/learn/recommendation-letters" },
  ],
  bursary: [
    { title: "Scholarship application mastery", description: "Organise your evidence and application requirements.", href: "/learn/scholarship-application-mastery" },
    { title: "CV and résumé mastery", description: "Present your academic and extracurricular experience.", href: "/learn/cv-and-resume-mastery" },
  ],
  fellowship: [
    { title: "Fellowship applications", description: "Shape a focused application around programme priorities.", href: "/learn/fellowship-applications" },
    { title: "Personal statements", description: "Communicate your purpose, experience and direction.", href: "/learn/personal-statements" },
    { title: "CV and résumé mastery", description: "Make your experience easy for a selection panel to assess.", href: "/learn/cv-and-resume-mastery" },
  ],
  research_opportunity: [
    { title: "Research proposals", description: "Develop a focused question, method and research plan.", href: "/learn/research-proposals" },
    { title: "CV and résumé mastery", description: "Present research experience and relevant skills.", href: "/learn/cv-and-resume-mastery" },
  ],
  grant: [
    { title: "Grant applications", description: "Build a clear case for support and a defensible budget.", href: "/learn/grant-applications" },
    { title: "Research proposals", description: "Turn an idea into a structured project plan.", href: "/learn/research-proposals" },
  ],
  competition: [
    { title: "Build a technical portfolio", description: "Show evidence of your work, process and results.", href: "/learn/build-a-technical-portfolio" },
    { title: "CV and résumé mastery", description: "Present relevant achievements clearly.", href: "/learn/cv-and-resume-mastery" },
  ],
  internship: [
    { title: "CV and résumé mastery", description: "Make your skills and experience easy to evaluate.", href: "/learn/cv-and-resume-mastery" },
    { title: "Technical interview preparation", description: "Practise explaining your decisions and capabilities.", href: "/learn/technical-interview-preparation" },
  ],
  graduate_programme: [
    { title: "CV and résumé mastery", description: "Present your academic record and early-career experience.", href: "/learn/cv-and-resume-mastery" },
    { title: "Career strategy in the AI age", description: "Build a practical early-career development plan.", href: "/learn/career-strategy-in-the-ai-age" },
  ],
  traineeship: [
    { title: "CV and résumé mastery", description: "Translate projects and experience into evidence of capability.", href: "/learn/cv-and-resume-mastery" },
    { title: "Remote work readiness", description: "Strengthen communication and independent-work habits.", href: "/learn/remote-work-readiness" },
  ],
  apprenticeship: [
    { title: "CV and résumé mastery", description: "Show practical skills and relevant experience.", href: "/learn/cv-and-resume-mastery" },
    { title: "Technical interview preparation", description: "Prepare to demonstrate how you solve problems.", href: "/learn/technical-interview-preparation" },
  ],
  accelerator: [
    { title: "Startup validation", description: "Test the problem, customer and demand before scaling.", href: "/learn/startup-validation" },
    { title: "Fundraising fundamentals", description: "Understand capital, investor fit and fundraising preparation.", href: "/learn/fundraising-fundamentals" },
  ],
  job: [
    { title: "Job search systems", description: "Build a repeatable pipeline for finding and pursuing roles.", href: "/learn/job-search-systems" },
    { title: "CV and résumé mastery", description: "Tailor your evidence to the role requirements.", href: "/learn/cv-and-resume-mastery" },
  ],
  exchange: [
    { title: "International study applications", description: "Understand the planning and evidence behind international study applications.", href: "/learn/international-study-applications" },
    { title: "Personal statements", description: "Explain your academic purpose and the value of the exchange.", href: "/learn/personal-statements" },
  ],
  training: [
    { title: "Remote work readiness", description: "Build communication, collaboration and independent learning habits.", href: "/learn/remote-work-readiness" },
    { title: "CV and résumé mastery", description: "Present relevant experience and learning outcomes.", href: "/learn/cv-and-resume-mastery" },
  ],
  conference: [
    { title: "CV and résumé mastery", description: "Prepare a concise profile of your work and experience.", href: "/learn/cv-and-resume-mastery" },
    { title: "Personal statements", description: "Make your research interests and reasons for attending clear.", href: "/learn/personal-statements" },
  ],
  award: [
    { title: "Scholarship application mastery", description: "Organise your evidence and application requirements.", href: "/learn/scholarship-application-mastery" },
    { title: "CV and résumé mastery", description: "Present achievements and relevant experience clearly.", href: "/learn/cv-and-resume-mastery" },
  ],
  other: [
    { title: "CV and résumé mastery", description: "Present your experience and transferable skills clearly.", href: "/learn/cv-and-resume-mastery" },
    { title: "Career strategy in the AI age", description: "Build a practical plan for learning and career development.", href: "/learn/career-strategy-in-the-ai-age" },
  ],
};
export function preparationResources(opportunity: Opportunity): PreparationResource[] {
  const kind = String(kindOfOpportunity(opportunity));
  return RESOURCES[kind] ?? RESOURCES.other;
}
