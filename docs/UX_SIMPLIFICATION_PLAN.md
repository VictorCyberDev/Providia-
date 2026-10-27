# Simplifying Home, Learn and Career

Status: built on 2026-10-27 (Home, Learn, Career overview and tabs, course links). The database step for Learn's data is separate.

Written 2026-10-27 after the owner's feedback: Home has too much on it, Learn says "unavailable", Career shows everything at once, and a recommended course should always link to the course.

## What is wrong today (read from the code)

| Page | What the code does | Why it feels heavy or broken |
| --- | --- | --- |
| Home (`src/components/home/HomeView.tsx`) | "Mission Control": about 14 modules in one scroll plus a side column: install card, trial card, journey strip, next action, deadlines, goal, learning, applications, radar, fits, gaps, proof, what changed, Today teaser, profile nudge, workspace links | The earlier home had three things: one focus card, your picks, what closes soon (`git show b00179b:src/components/home/HomeView.tsx`). Every Career Twin module was added to the same page. |
| Learn (`src/app/app/learn/page.tsx`) | One database read for enrolments and certificates. If it throws, the whole page is replaced by "Your learning is temporarily unavailable" | The learning tables (migrations 0050 onward) are not in the live database yet, so the read always fails. The catalogue, which needs no database, is hidden along with it. |
| Career (`src/app/app/career/page.tsx`) | Eight sections on one page (readiness, next step, what changed, gaps, skill map, evidence map, path, opportunities), each with an explanatory intro, plus a method footer | Explanations and secondary views compete with the one thing a person came for: how ready am I and what do I do next. |
| Course links | Career gaps, the next-step button and the path link to `/learn/<course>`. The Home gaps and learning modules name things without a link. Where no course exists the page says so. | Inconsistent: not every place that names a course links to it. |

## What the research says

- Progressive disclosure: show the few things most people need first and defer the rest, in two levels, because designs with more than two levels lose people. Keep the first list short, label the way to the second level clearly, and do not offer several routes to the same secondary content. Do not hide what people use often, and check the split against real usage, not analytics alone. Source: [Nielsen Norman Group, Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/).
- Loading: show a progress indicator for waits over about a second. For a dashboard that pulls from several sources, load in batches: structure first, then data, with blank space or skeletons only on cards and lists, not on buttons. Source: [Carbon Design System, loading pattern](https://carbondesignsystem.com/patterns/loading-pattern). Skeleton screens are not a guaranteed win; one study found a spinner performed better, so test them.
- Streaming in Next.js: wrap each independent data region in its own `Suspense` so one slow or failed region does not block the others, and use `loading.js` for the route. Source: the Next.js docs bundled in `node_modules/next/dist/docs` (`loading.md`, `06-fetching-data.md`).
- Not found: the search did not return case studies of specific brands' home screens, so this plan does not claim what any particular company does. The rules above are the published principles.

## Plan

### 1. Home: one focus, two short lists, everything else one tap away

Level 1 (always visible, at most four blocks; as built: next step, closing soon, top opportunity):
1. Greeting and the bell (what changed becomes a count on the bell, not a block).
2. **One next step**, chosen by the rules the Career Twin already computes (`twin.next`): an application closing within 7 days, else continue the course in progress, else finish the profile, else the best scholarship match. One button.
3. **Closing soon**: at most 3 items.
4. **Top opportunity**: the radar's top pick with its fit, priority and one next action (the protected M7 radar). When there is no match yet, the matches block says what is missing instead. The full list of matches stays in Explore and on `/app/twin`.

Level 2 (one clear row of labelled links, each an existing page): Applications, Learning, Career, Proof, Today, Workspace, "Your full picture" (`/app/twin`). The Install and Trial cards become one dismissible banner, shown one at a time. Journey strip, goal, gaps, proof, radar and changes leave the home; their data stays on the pages that own them.

Rule to keep it clean: a test fails if the home renders more than four blocks or more than one primary button.

### 2. Learn: never replace the page with a warning

- The catalogue and "browse courses" render from content, with no database, so they appear immediately.
- "Courses in progress" and "Certificates" each stream in behind their own `Suspense` with a card-shaped skeleton. A failure shows a small inline note on that block with a retry, and "Continue" still opens the lesson.
- The real cause today is the missing database tables. Applying migrations 0045 to 0114 fixes the data; the code change makes sure a future outage degrades one block, not the page.

### 3. Career: overview first, detail behind tabs

Overview (level 1): the role, readiness as one label and one number, **one next step** with its link, the top three gaps each with a course link or "no published course yet, here are practice tasks", and a single "what changed" line.
Tabs (level 2, labelled): Skills (gaps in full and the skill map), Evidence, Learning path, Opportunities.
"How this is calculated" and the framework version move into one disclosure instead of intros and a footer on every section. Page copy is cut to one sentence per section.

### 4. Every course mention links

One shared component renders a course reference. It always links to `/learn/<slug>`, and when no published course exists it says so and offers the practice tasks instead. A unit test fails if a recommendation renders a course title without a link, and a scan fails if a page renders a course name outside that component.

## Order of work

1. Apply the remaining database changes (0045 to 0114). Learn works for real after this.
2. Learn resilience (small, low risk).
3. Home simplification.
4. Career overview and tabs, plus the link component.
Each step ships alone with tests and can be rolled back alone.

## Decisions for the owner

- Home Level 1 as above (one next step, closing soon, picks)? Anything you want kept on the home?
- Career: tabs (recommended) or one page with collapsible sections?
