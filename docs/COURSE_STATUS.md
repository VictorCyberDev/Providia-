# Course library status (locked 2026-10-26)

Authoring was **paused by the owner** at 127 of the 200-course matrix. Every authored course passes the programmatic quality gate (`npm run audit:courses`; the full 200-course gate is `COURSE_STRICT=1` and is expected to fail until the remaining courses exist). The 200-course requirement of the mandate is therefore **not met**; nothing here is padded to look complete.

## Audit counts for the 127 authored courses (measured by `auditCourses`)

| Measure | Count |
| --- | --- |
| Schools (curricula) | 4 (AI & Emerging Technology; Software, Product and Design; Leadership and Entrepreneurship; Career and Opportunity Mastery) |
| Curriculum clusters in the matrix | 20 (17 with at least one published course) |
| Learning paths | 39 |
| Courses | 127 |
| Modules | 720 |
| Lessons | 1,616 |
| Learning objectives (course + lesson) | 5,902 |
| Exercises (one per lesson) | 1,616 |
| Checkpoint questions | 4,823 |
| Assessment items (127 assessments) | 2,136 |
| Projects | 127 |
| Course work simulations | 127 (plus 7 standalone Mastery simulations, 2 standalone projects, 2 standalone assessments) |
| Role mappings | 298 |
| Skill mappings | 335 |
| Words of lesson explanation and examples | 863,037 |
| References | 745 (389 unique URLs; see COURSE_REFERENCES_CHECK.md) |

## Progress by cluster

| School | Cluster | Authored | Planned total |
| --- | --- | --- | --- |
| AI & Emerging Technology | AI Foundations | 10 | 10 |
| AI & Emerging Technology | Prompt and Context Engineering | 10 | 10 |
| AI & Emerging Technology | AI Agents | 10 | 10 |
| AI & Emerging Technology | Agent Protocols and Tools | 10 | 10 |
| AI & Emerging Technology | LLM Application Engineering | 10 | 10 |
| AI & Emerging Technology | RAG and Knowledge Systems | 10 | 10 |
| AI & Emerging Technology | AI Evaluation and Reliability | 10 | 10 |
| AI & Emerging Technology | Multimodal and Creative AI | 10 | 10 |
| AI & Emerging Technology | AI Automation and Work | 10 | 10 |
| AI & Emerging Technology | Applied AI for Business | 10 | 10 |
| Software, Product and Design | Python and Backend | 10 | 10 |
| Software, Product and Design | Web Engineering | 10 | 10 |
| Software, Product and Design | Cloud, DevOps and Security | 7 | 10 |
| Software, Product and Design | Product and UX Design | 0 | 10 |
| Software, Product and Design | Advanced Engineering | 0 | 10 |
| Leadership and Entrepreneurship | Leadership | 0 | 10 |
| Leadership and Entrepreneurship | Entrepreneurship | 0 | 10 |
| Leadership and Entrepreneurship | Growth and Operations | 0 | 10 |
| Career and Opportunity Mastery | Career Launch | 0 | 10 |
| Career and Opportunity Mastery | Opportunity Mastery | 0 | 10 |

## Still to author (73)

- **Cloud, DevOps and Security** (Software, Product and Design): Cybersecurity Fundamentals; Secure Coding; DevOps and Production Reliability
- **Product and UX Design** (Software, Product and Design): UI Design Fundamentals; UX Design Fundamentals; Figma; User Research; Interaction Design; Design Systems; Mobile UX; Accessibility Design; Product Design; AI Product Design
- **Advanced Engineering** (Software, Product and Design): System Design; Software Architecture; Testing and Test Automation; API Design; Database Design; Performance Engineering; Mobile Application Development; Data Engineering Fundamentals; Open Source Engineering; AI-Assisted Software Engineering
- **Leadership** (Leadership and Entrepreneurship): Leadership Fundamentals; Leading in the AI Era; Team Management; Cross-Functional Leadership; Strategic Thinking; Decision Making; Executive Communication; Conflict Resolution; Mentorship and Coaching; Leading Remote Teams
- **Entrepreneurship** (Leadership and Entrepreneurship): Entrepreneurship Fundamentals; Startup Ideation; Customer Discovery; Startup Validation; Business Models; MVP Development; Product-Market Fit; Startup Finance; Fundraising Fundamentals; Founder Leadership
- **Growth and Operations** (Leadership and Entrepreneurship): Go-to-Market Strategy; B2B Sales; Digital Marketing; Growth Marketing; Content Strategy; Negotiation; Business Development; Operations Management; Financial Literacy for Founders; Building an AI-First Company
- **Career Launch** (Career and Opportunity Mastery): Career Strategy in the AI Age; Build a Technical Portfolio; GitHub Portfolio; CV and Resume Mastery; LinkedIn Profile Strategy; Job Search Systems; Technical Interview Preparation; Behavioral Interviews; Remote Work Readiness; Freelancing and Independent Work
- **Opportunity Mastery** (Career and Opportunity Mastery): How to Find Scholarships; Scholarship Application Mastery; Personal Statements; Recommendation Letters; Fellowship Applications; Grant Applications; Research Proposals; International Study Applications; Scholarship Interview Preparation; Opportunity Scam Detection

Each remaining course already has its plan entry (level, prerequisites, skills, roles, hours) in `content/courses/_matrix/plan-<school>.json`, so it can be authored later with the same pipeline and the same gate. Public pages treat unauthored courses honestly: learning paths and role pages label them "Planned, not yet published" and never link them, and the Next Best Action says "no published course yet" instead of inventing one.
