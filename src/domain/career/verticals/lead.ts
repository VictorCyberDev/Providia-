import type { Importance, Level, RoleRequirement, Skill, CareerFramework } from "../types";

/** Compact constructors keep the authored data readable. They add no logic. */
const s = (slug: string, name: string, competency: string, summary: string, prerequisites: string[], related: string[]): Skill => ({
  id: `lead.${slug}`,
  name,
  summary,
  competency,
  prerequisites: prerequisites.map((p) => `lead.${p}`),
  related: related.map((p) => `lead.${p}`),
});

const q = (slug: string, importance: Importance, target: Level, why: string): RoleRequirement => ({ skill: `lead.${slug}`, importance, target, why });

/**
 * Skill, competency and role framework for the "Leadership and Entrepreneurship" school.
 * An authored framework: skills describe observable competence, prerequisites describe true learning dependency.
 */
export const framework: CareerFramework = {
  info: {
    vertical: "lead",
    version: "1.0.0",
    basis:
      "Authored by Providia from established leadership, entrepreneurship, go-to-market and operations practice. It is a competency framework, not labour-market data: it is not derived from employer job postings, salaries or hiring outcomes, and it makes no claim about demand or pay. Role requirements describe what the work involves and are reviewed by people, not generated.",
    reviewedOn: "2026-10-25",
  },
  competencies: [
    { id: "leading-people", name: "Leading People", summary: "Building, running and developing teams: setting direction, delegating, coaching, resolving conflict and leading across functions and distance." },
    { id: "judgement-strategy", name: "Judgement and Strategy", summary: "Making sound decisions under uncertainty and turning them into a coherent strategy, including how AI changes the leader's job." },
    { id: "communication-influence", name: "Communication and Influence", summary: "Communicating clearly with senior audiences and reaching agreements through negotiation." },
    { id: "venture-building", name: "Venture Building", summary: "Finding a problem worth solving, proving that customers have it, designing a business around it and building the first product." },
    { id: "business-finance", name: "Business Finance", summary: "Reading and using financial information, planning a startup's money and raising capital responsibly." },
    { id: "go-to-market-growth", name: "Go-to-Market and Growth", summary: "Reaching customers: market entry, sales, marketing, growth experiments and partnerships." },
    { id: "operations-ai", name: "Operations and AI-Enabled Organisations", summary: "Running the work of an organisation reliably and designing it so that people and AI systems work together safely." },
  ],
  skills: [
    // Leading people
    s("leadership-foundations", "Leadership foundations", "leading-people", "Understands what leaders are accountable for, how leadership differs from management, and how to set direction, expectations and an example that a small group will follow.", [], ["decision-making", "executive-communication"]),
    s("team-management", "Team management", "leading-people", "Runs a team week to week: sets goals, delegates with clear ownership, holds one-to-ones, gives feedback and handles performance and workload fairly.", ["leadership-foundations"], ["coaching-and-mentoring", "operations-management"]),
    s("coaching-and-mentoring", "Coaching and mentoring", "leading-people", "Develops other people by asking good questions, giving specific feedback and agreeing growth goals, without simply handing over answers.", ["leadership-foundations"], ["team-management"]),
    s("conflict-resolution", "Conflict resolution", "leading-people", "Handles disagreement between people or groups by separating interests from positions, facilitating a conversation and reaching an outcome that holds.", ["leadership-foundations"], ["negotiation", "cross-functional-leadership"]),
    s("remote-team-leadership", "Remote and distributed team leadership", "leading-people", "Leads people who are not co-located through written communication, explicit working agreements, asynchronous habits and deliberate trust-building across time zones.", ["team-management"], ["executive-communication"]),
    s("cross-functional-leadership", "Cross-functional leadership", "leading-people", "Gets work done through people who do not report to you by aligning goals across functions, clarifying decision rights and managing dependencies and trade-offs.", ["team-management"], ["conflict-resolution", "operations-management"]),
    s("founder-leadership", "Founder leadership", "leading-people", "Leads a young company as its founder: shares the vision, makes early hires, divides roles with co-founders, manages their own energy and decides when to delegate.", ["leadership-foundations"], ["entrepreneurial-mindset", "fundraising"]),

    // Judgement and strategy
    s("decision-making", "Decision making", "judgement-strategy", "Frames a decision, separates reversible from irreversible choices, weighs evidence and uncertainty, records the reasoning and recognises common cognitive biases.", [], ["strategic-thinking"]),
    s("strategic-thinking", "Strategic thinking", "judgement-strategy", "Analyses an organisation's position and options, chooses where to compete and what not to do, and expresses the choice as priorities that others can act on.", ["decision-making"], ["business-model-design", "go-to-market-planning"]),
    s("leading-with-ai", "Leading with AI", "judgement-strategy", "Understands what current AI tools can and cannot do well enough to decide where a team should use them, how work and roles change, and who stays accountable for results.", ["leadership-foundations", "decision-making"], ["responsible-ai-adoption", "ai-first-company-design"]),

    // Communication and influence
    s("executive-communication", "Executive communication", "communication-influence", "Communicates with senior audiences concisely: leads with the conclusion, structures a briefing or proposal, supports it with the right evidence and asks for a clear decision.", [], ["leadership-foundations", "negotiation"]),
    s("negotiation", "Negotiation", "communication-influence", "Prepares and conducts a negotiation: knows own alternatives and the other side's interests, trades value rather than concessions and closes with agreed, specific terms.", ["executive-communication"], ["conflict-resolution", "business-development"]),

    // Venture building
    s("entrepreneurial-mindset", "Entrepreneurial mindset", "venture-building", "Understands what starting a venture involves, including risk, uncertainty and the founder's commitments, and works through problems by testing assumptions rather than planning everything first.", [], ["opportunity-ideation", "founder-leadership"]),
    s("opportunity-ideation", "Opportunity identification and ideation", "venture-building", "Finds real problems worth solving from trends, personal experience and observation, generates several candidate ideas and filters them with explicit criteria.", ["entrepreneurial-mindset"], ["customer-discovery"]),
    s("customer-discovery", "Customer discovery", "venture-building", "Learns what customers actually do and need through well-run interviews and observation, avoiding leading questions, and records findings that can change the plan.", ["opportunity-ideation"], ["idea-validation", "go-to-market-planning"]),
    s("idea-validation", "Idea validation", "venture-building", "Designs cheap experiments with a stated success threshold to test the riskiest assumptions of a venture idea, and decides to continue, change direction or stop from the results.", ["customer-discovery"], ["mvp-building", "product-market-fit"]),
    s("business-model-design", "Business model design", "venture-building", "Describes how a venture creates, delivers and captures value: customer segments, value proposition, channels, revenue streams and cost structure, and tests whether the pieces fit together.", ["idea-validation"], ["startup-financial-planning", "strategic-thinking"]),
    s("mvp-building", "MVP building", "venture-building", "Scopes and builds the smallest product that tests the key assumption with real users, chooses what to leave out and measures what the first users do.", ["idea-validation", "business-model-design"], ["product-market-fit", "growth-experimentation"]),
    s("product-market-fit", "Product-market fit", "venture-building", "Judges whether a product is meeting a real market need using retention, usage and customer evidence, and decides whether to iterate, pivot or start scaling.", ["mvp-building"], ["growth-experimentation", "go-to-market-planning"]),

    // Business finance
    s("financial-literacy", "Financial literacy for founders", "business-finance", "Reads an income statement, balance sheet and cash-flow statement, and understands margin, cash versus profit, burn and unit economics well enough to question the numbers.", [], ["startup-financial-planning", "operations-management"]),
    s("startup-financial-planning", "Startup financial planning", "business-finance", "Builds a simple financial model for a young company, forecasts revenue, costs and runway under stated assumptions and revises it as actuals arrive.", ["financial-literacy", "business-model-design"], ["fundraising"]),
    s("fundraising", "Fundraising", "business-finance", "Understands funding options and how equity rounds work, prepares a pitch and supporting material, and weighs the cost of capital and investor terms before accepting money.", ["startup-financial-planning"], ["founder-leadership", "executive-communication"]),

    // Go-to-market and growth
    s("go-to-market-planning", "Go-to-market planning", "go-to-market-growth", "Plans how a product reaches its first customers: chooses a target segment, positioning, pricing approach, channels and the metrics that show whether the plan works.", ["customer-discovery", "business-model-design"], ["b2b-sales", "digital-marketing"]),
    s("b2b-sales", "B2B sales", "go-to-market-growth", "Runs a business-to-business sales process: qualifies prospects, runs discovery and demo conversations, handles objections and manages a pipeline to a close.", ["go-to-market-planning", "executive-communication"], ["negotiation", "business-development"]),
    s("digital-marketing", "Digital marketing", "go-to-market-growth", "Plans and runs digital marketing across search, social, email and paid channels, sets a budget against goals and reads channel metrics honestly.", ["go-to-market-planning"], ["content-marketing", "growth-experimentation"]),
    s("growth-experimentation", "Growth experimentation", "go-to-market-growth", "Improves acquisition, activation and retention through a repeatable cycle of hypotheses, controlled tests and decisions based on sufficient evidence.", ["digital-marketing"], ["product-market-fit", "mvp-building"]),
    s("content-marketing", "Content strategy and marketing", "go-to-market-growth", "Plans content around audience needs and business goals, builds an editorial approach and measures whether content brings in and keeps the right audience.", ["digital-marketing"], ["growth-experimentation"]),
    s("business-development", "Business development", "go-to-market-growth", "Finds, shapes and closes partnerships and strategic deals: identifies fit, builds the case for both sides, negotiates terms and manages the relationship afterwards.", ["b2b-sales", "negotiation"], ["go-to-market-planning", "cross-functional-leadership"]),

    // Operations and AI-enabled organisations
    s("operations-management", "Operations management", "operations-ai", "Plans and runs the recurring work of an organisation: sets measures, manages capacity and quality, and keeps delivery reliable as demand changes.", ["decision-making"], ["process-design", "financial-literacy"]),
    s("process-design", "Process design and improvement", "operations-ai", "Maps a process end to end, finds bottlenecks and waste with data, redesigns it and checks that the change really improved the result.", ["operations-management"], ["ai-first-company-design"]),
    s("ai-first-company-design", "AI-first company design", "operations-ai", "Designs how a company's work is split between people and AI systems: which workflows to automate, where humans review, how cost and quality are measured and how the company stays resilient.", ["operations-management", "leading-with-ai"], ["process-design", "responsible-ai-adoption"]),
    s("responsible-ai-adoption", "Responsible AI adoption", "operations-ai", "Introduces AI into work with attention to data privacy, accuracy, bias, human oversight and clear accountability, and sets simple policies for staff to follow.", ["leading-with-ai"], ["ai-first-company-design"]),
  ],
  roles: [
    {
      id: "team-lead",
      name: "Team Lead",
      family: "People leadership",
      summary: "Leads a small team day to day: sets priorities, develops people, handles conflict and keeps delivery on track.",
      requirements: [
        q("leadership-foundations", "core", "assessed", "A team lead has to understand what they are accountable for and how to set direction and expectations."),
        q("team-management", "core", "demonstrated", "Running goals, delegation, one-to-ones and feedback for a real team is the centre of the job."),
        q("coaching-and-mentoring", "important", "assessed", "Team members grow through regular coaching rather than only task instructions."),
        q("conflict-resolution", "important", "assessed", "Disagreements inside the team are the lead's to resolve before they damage delivery."),
        q("executive-communication", "important", "assessed", "The lead reports upwards and has to present priorities, risks and requests concisely."),
        q("decision-making", "important", "assessed", "The lead makes daily trade-off calls and should record reasoning other people can follow."),
        q("remote-team-leadership", "supporting", "assessed", "Many teams are partly or fully distributed and need explicit working agreements."),
        q("cross-functional-leadership", "supporting", "practised", "The team depends on others, so the lead needs to align work across functions."),
        q("leading-with-ai", "supporting", "assessed", "The lead decides where the team can sensibly use AI tools and stays accountable for the output."),
      ],
    },
    {
      id: "startup-founder",
      name: "Startup Founder",
      family: "Entrepreneurship",
      summary: "Starts a company: finds a problem, validates it with customers, builds a first product, plans the money and leads the first people.",
      requirements: [
        q("entrepreneurial-mindset", "important", "assessed", "A founder works through uncertainty by testing assumptions and understands the commitments of starting a venture."),
        q("opportunity-ideation", "supporting", "assessed", "Choosing which problem to work on starts with finding and filtering real opportunities."),
        q("customer-discovery", "core", "demonstrated", "A founder who has not spoken to real customers is building on guesses, so this must be shown in practice."),
        q("idea-validation", "core", "demonstrated", "Founders need to test the riskiest assumptions cheaply before committing time and money."),
        q("business-model-design", "core", "assessed", "The venture needs a coherent account of who pays, for what, and at what cost."),
        q("mvp-building", "core", "demonstrated", "A founder must be able to get a first product in front of users and measure what happens."),
        q("product-market-fit", "important", "assessed", "Deciding whether to iterate, pivot or scale depends on reading evidence of real demand."),
        q("startup-financial-planning", "important", "assessed", "Runway and burn decide how long the company can keep experimenting."),
        q("fundraising", "important", "assessed", "Many ventures need outside capital and the founder must understand its cost and terms."),
        q("founder-leadership", "important", "assessed", "Early hires, co-founder roles and the founder's own limits shape whether the company survives."),
        q("go-to-market-planning", "important", "assessed", "A product needs a plan for reaching its first customers."),
        q("negotiation", "supporting", "practised", "Founders negotiate with customers, suppliers, hires and investors from day one."),
        q("ai-first-company-design", "supporting", "assessed", "A small company can design its work around AI systems from the start, with human review where it matters."),
      ],
    },
    {
      id: "growth-marketer",
      name: "Growth Marketer",
      family: "Growth and marketing",
      summary: "Brings in and retains customers through digital channels and content, using experiments to decide what to keep.",
      requirements: [
        q("digital-marketing", "core", "demonstrated", "The role runs campaigns across channels against a budget and goal, so it has to be shown on a real plan."),
        q("growth-experimentation", "core", "demonstrated", "Choosing what to scale depends on running tests properly and acting on the evidence."),
        q("content-marketing", "important", "assessed", "Content is a main acquisition channel and needs a strategy tied to audience needs."),
        q("customer-discovery", "important", "assessed", "Good messaging starts from what customers actually say and do."),
        q("go-to-market-planning", "important", "assessed", "Campaigns sit inside a positioning, pricing and channel plan."),
        q("product-market-fit", "supporting", "practised", "Growth work only pays off once the product holds its users, so the marketer should read retention evidence."),
        q("financial-literacy", "supporting", "assessed", "Acquisition cost and margin decide whether growth is worth buying."),
        q("executive-communication", "supporting", "practised", "Results and budget requests have to be presented clearly to leadership."),
      ],
    },
    {
      id: "business-development-manager",
      name: "Business Development Manager",
      family: "Sales and partnerships",
      summary: "Finds and closes B2B sales and strategic partnerships, negotiating terms that work for both sides.",
      requirements: [
        q("business-development", "core", "demonstrated", "Identifying and structuring a partnership or deal is the main output of the role."),
        q("b2b-sales", "core", "assessed", "Qualification, discovery, objection handling and pipeline management underpin every deal."),
        q("negotiation", "core", "assessed", "Terms are agreed through negotiation, so preparation and trading value are essential."),
        q("go-to-market-planning", "important", "assessed", "Deals follow from a target segment and positioning that the manager must understand."),
        q("executive-communication", "important", "assessed", "Proposals go to senior decision makers who want conclusions, evidence and a clear ask."),
        q("customer-discovery", "supporting", "practised", "Understanding a prospect's real problem shapes the offer."),
        q("financial-literacy", "supporting", "practised", "Pricing and deal terms need to be checked against margin and cash impact."),
        q("cross-functional-leadership", "supporting", "practised", "Closing and delivering deals means coordinating product, legal, finance and delivery teams."),
        q("conflict-resolution", "supporting", "practised", "Disputes with partners and customers must be handled without losing the relationship."),
      ],
    },
    {
      id: "operations-manager",
      name: "Operations Manager",
      family: "Operations",
      summary: "Keeps an organisation's recurring work reliable and improving, with attention to people, cost and the sensible use of automation and AI.",
      requirements: [
        q("operations-management", "core", "demonstrated", "Planning capacity, quality and measures for real recurring work is the core of the role."),
        q("process-design", "core", "assessed", "Operations managers find bottlenecks and redesign processes using data."),
        q("decision-making", "important", "assessed", "Daily trade-offs between cost, speed and quality need clear reasoning."),
        q("team-management", "important", "assessed", "Operations is delivered through teams that need goals, delegation and feedback."),
        q("financial-literacy", "important", "assessed", "Budgets, cost control and margins are part of running operations."),
        q("cross-functional-leadership", "important", "assessed", "Operations depends on sales, product, finance and suppliers and has to align them."),
        q("leading-with-ai", "supporting", "practised", "Managers decide where AI tools can take on parts of the workflow."),
        q("ai-first-company-design", "supporting", "assessed", "Designing which work is automated and where people review is increasingly an operations question."),
        q("strategic-thinking", "supporting", "practised", "Operations plans must follow the organisation's priorities."),
        q("conflict-resolution", "supporting", "practised", "Capacity and priority disputes between teams arise often and need resolving."),
      ],
    },
    {
      id: "product-owner",
      name: "Product Owner",
      family: "Product",
      summary: "Owns what a product team builds next: learns from customers, tests ideas, sets priorities and aligns the people involved.",
      requirements: [
        q("customer-discovery", "core", "demonstrated", "Priorities should rest on real customer evidence gathered by the owner."),
        q("mvp-building", "core", "assessed", "The owner scopes the smallest thing that tests an assumption and decides what to leave out."),
        q("product-market-fit", "important", "assessed", "The owner reads usage and retention to judge whether the product is meeting a real need."),
        q("idea-validation", "important", "assessed", "Features and ideas are tested with a stated success threshold before heavy investment."),
        q("strategic-thinking", "important", "assessed", "The backlog has to follow a clear product strategy and a choice of what not to do."),
        q("cross-functional-leadership", "important", "assessed", "Design, engineering, sales and support all depend on the owner's decisions without reporting to them."),
        q("executive-communication", "important", "assessed", "The owner defends priorities and asks for decisions from senior stakeholders."),
        q("decision-making", "important", "assessed", "Constant trade-offs under uncertainty need recorded and consistent reasoning."),
        q("business-model-design", "supporting", "practised", "Product choices should fit how the business earns money."),
        q("growth-experimentation", "supporting", "practised", "Activation and retention improvements are tested through controlled experiments."),
      ],
    },
  ],
};
