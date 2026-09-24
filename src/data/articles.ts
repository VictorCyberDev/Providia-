import type { Article } from "./types";

/** FICTIONAL editorial content for the demo build. */
export const ARTICLES: Article[] = [
  {
    slug: "northlight-stem-futures-scholarship",
    title: "Northlight STEM Futures: what it covers and how to stand out",
    dek: "A full-tuition award for first-generation science students. Here’s who it’s for, what to prepare, and the one thing most applicants miss.",
    opportunityId: "opp-01",
    kind: "opportunity",
    author: { name: "Ada Mensah (fictional)", role: "Scholarships editor" },
    authorship: "human-ai-assisted",
    reviewedBy: "Tomás Reyes (fictional), Fact-check",
    published: "2026-09-10",
    updated: "2026-09-18",
    readMinutes: 5,
    keyFacts: [
      { label: "Award", value: "Full tuition + £18,000/year stipend" },
      { label: "Level", value: "Undergraduate" },
      { label: "Deadline", value: "30 Nov 2026" },
      { label: "English test", value: "May be waived", verify: true },
    ],
    sections: [
      { heading: "Who it’s for", body: ["The (fictional) Northlight STEM Futures Scholarship supports students who will be the first in their family to attend university and who plan to study engineering, computing or a natural science.", "Applicants from any country can apply. There is no application fee — if anyone asks you to pay to apply, report it."] },
      { heading: "What you’ll need", body: ["- An academic transcript\n- A 650-word personal statement\n- Two recommendation letters, one from a science teacher\n- A passport or national ID", "The English test requirement may be waived for students schooled in English. We couldn’t confirm this from the source, so treat it as ‘verify with provider’."] },
      { heading: "How to stand out", body: ["Reviewers read hundreds of statements that say ‘I am passionate about science’. The strongest applications show it with one specific story: a problem you noticed, what you tried, and what you learned when it didn’t work the first time.", "Ask your referees early and give them a one-page brag sheet so they can write specifics rather than adjectives."] },
    ],
  },
];
