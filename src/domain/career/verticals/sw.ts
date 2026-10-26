import type { CareerFramework } from "../types";

/** Skill, competency and role framework for the "Software, Product and Design" school. Authored by Providia; see info.basis. */
export const framework: CareerFramework = {
  "info": {
    "vertical": "sw",
    "version": "1.0.0",
    "basis": "Authored by Providia from software engineering and design professional practice and the content of the school's courses. It is not derived from employer job postings, salary data or hiring outcomes, and it does not state or imply any labour-market statistic. Treat targets as a reasoned curriculum standard, not an employer requirement.",
    "reviewedOn": "2026-10-25"
  },
  "competencies": [
    {
      "id": "programming",
      "name": "Programming foundations",
      "summary": "Writing correct, readable programs in the core languages used across software work, and tracking that work in version control."
    },
    {
      "id": "backend",
      "name": "Backend and data",
      "summary": "Building server-side services and storing, querying and moving data reliably."
    },
    {
      "id": "web",
      "name": "Web and mobile engineering",
      "summary": "Building interfaces for browsers and phones: markup, TypeScript, React and Next.js, with the full-stack and mobile skills built on them."
    },
    {
      "id": "platform",
      "name": "Platform and delivery",
      "summary": "Running software: Linux, containers, automated delivery, cloud and serverless platforms and production reliability."
    },
    {
      "id": "quality",
      "name": "Quality and performance",
      "summary": "Showing that software works and keeps working: automated tests, performance measurement and accessibility in code."
    },
    {
      "id": "security",
      "name": "Security engineering",
      "summary": "Understanding how systems are attacked and building authentication and code that resists common attacks."
    },
    {
      "id": "design",
      "name": "Product and interface design",
      "summary": "Designing interfaces and products people can use: visual design, interaction, prototyping, design systems and accessible design."
    },
    {
      "id": "research",
      "name": "User research",
      "summary": "Finding out what users need and whether a design works, using evidence from real users."
    },
    {
      "id": "architecture",
      "name": "Architecture and engineering practice",
      "summary": "Shaping systems and APIs, collaborating in open source and using AI tools in engineering without giving up responsibility for the result."
    }
  ],
  "skills": [
    {
      "id": "sw.python-programming",
      "name": "Python programming",
      "summary": "Writes correct Python programs using variables, control flow, functions, data structures, files and modules, and can read and debug other people's Python.",
      "competency": "programming",
      "prerequisites": [],
      "related": [
        "sw.javascript-fundamentals"
      ]
    },
    {
      "id": "sw.python-automation",
      "name": "Python automation",
      "summary": "Automates repetitive work with Python scripts: working with files, the operating system, HTTP APIs and scheduled jobs, with sensible error handling and logging.",
      "competency": "programming",
      "prerequisites": [
        "sw.python-programming"
      ],
      "related": [
        "sw.linux-command-line",
        "sw.data-pipelines"
      ]
    },
    {
      "id": "sw.python-advanced",
      "name": "Advanced Python",
      "summary": "Uses Python's deeper features well: classes and protocols, generators, decorators, context managers, typing and concurrency, and judges when each is warranted.",
      "competency": "programming",
      "prerequisites": [
        "sw.python-programming"
      ],
      "related": [
        "sw.software-testing"
      ]
    },
    {
      "id": "sw.javascript-fundamentals",
      "name": "JavaScript fundamentals",
      "summary": "Writes modern JavaScript: scoping, functions and closures, modules, asynchronous code with promises, and manipulating the browser DOM.",
      "competency": "programming",
      "prerequisites": [],
      "related": [
        "sw.html-css",
        "sw.typescript"
      ]
    },
    {
      "id": "sw.typescript",
      "name": "TypeScript",
      "summary": "Adds static types to JavaScript code, models data with unions and generics, and uses the compiler to catch defects before the code runs.",
      "competency": "programming",
      "prerequisites": [
        "sw.javascript-fundamentals"
      ],
      "related": [
        "sw.react"
      ]
    },
    {
      "id": "sw.git-version-control",
      "name": "Git version control",
      "summary": "Tracks work with Git: commits, branches, merges, rebasing, resolving conflicts, and collaborating through pull requests and code review.",
      "competency": "programming",
      "prerequisites": [],
      "related": [
        "sw.open-source-contribution",
        "sw.ci-cd"
      ]
    },
    {
      "id": "sw.sql-querying",
      "name": "SQL querying",
      "summary": "Retrieves and shapes relational data with SQL: joins, aggregation, subqueries, window functions and writes, and reads a query plan at a basic level.",
      "competency": "backend",
      "prerequisites": [],
      "related": [
        "sw.database-design",
        "sw.data-pipelines"
      ]
    },
    {
      "id": "sw.database-design",
      "name": "Database design",
      "summary": "Models data for a relational database: entities, keys, normalisation, constraints and indexes, and chooses designs that keep data correct as the application changes.",
      "competency": "backend",
      "prerequisites": [
        "sw.sql-querying"
      ],
      "related": [
        "sw.postgresql-operations",
        "sw.system-design"
      ]
    },
    {
      "id": "sw.postgresql-operations",
      "name": "PostgreSQL in practice",
      "summary": "Uses PostgreSQL features and operations: data types, indexes, transactions and isolation, migrations, backups and diagnosing slow queries.",
      "competency": "backend",
      "prerequisites": [
        "sw.sql-querying"
      ],
      "related": [
        "sw.database-design",
        "sw.performance-engineering"
      ]
    },
    {
      "id": "sw.backend-development",
      "name": "Backend development",
      "summary": "Builds server-side applications that validate input, apply business rules, persist data and handle errors, configuration and logging in a maintainable structure.",
      "competency": "backend",
      "prerequisites": [
        "sw.python-programming"
      ],
      "related": [
        "sw.rest-api-implementation",
        "sw.authentication-authorization"
      ]
    },
    {
      "id": "sw.rest-api-implementation",
      "name": "REST API implementation",
      "summary": "Implements HTTP APIs: resources and routes, status codes, validation, pagination, error responses and automated tests against the running service.",
      "competency": "backend",
      "prerequisites": [
        "sw.backend-development"
      ],
      "related": [
        "sw.api-design",
        "sw.authentication-authorization"
      ]
    },
    {
      "id": "sw.caching",
      "name": "Caching",
      "summary": "Adds caches such as Redis to a system: chooses what to cache, sets expiry and invalidation rules, and reasons about stale data and failure of the cache.",
      "competency": "backend",
      "prerequisites": [
        "sw.backend-development"
      ],
      "related": [
        "sw.performance-engineering",
        "sw.system-design"
      ]
    },
    {
      "id": "sw.data-pipelines",
      "name": "Data pipelines",
      "summary": "Builds extract, transform and load jobs that move data between systems reliably: scheduling, idempotent reruns, validation of data quality and monitoring.",
      "competency": "backend",
      "prerequisites": [
        "sw.sql-querying",
        "sw.python-programming"
      ],
      "related": [
        "sw.python-automation",
        "sw.postgresql-operations"
      ]
    },
    {
      "id": "sw.html-css",
      "name": "HTML and CSS",
      "summary": "Builds semantic, responsive pages with HTML and CSS: document structure, the box model, flexbox and grid, and layouts that work from phone to desktop.",
      "competency": "web",
      "prerequisites": [],
      "related": [
        "sw.web-accessibility",
        "sw.javascript-fundamentals"
      ]
    },
    {
      "id": "sw.react",
      "name": "React",
      "summary": "Builds interactive interfaces with React components, props, state, effects and data fetching, and structures component trees that stay maintainable.",
      "competency": "web",
      "prerequisites": [
        "sw.typescript",
        "sw.html-css"
      ],
      "related": [
        "sw.nextjs",
        "sw.web-accessibility"
      ]
    },
    {
      "id": "sw.nextjs",
      "name": "Next.js",
      "summary": "Builds applications with Next.js: file-based routing, server and client components, data fetching, caching and rendering strategies and route handlers.",
      "competency": "web",
      "prerequisites": [
        "sw.react"
      ],
      "related": [
        "sw.full-stack-development",
        "sw.web-performance"
      ]
    },
    {
      "id": "sw.full-stack-development",
      "name": "Full-stack development",
      "summary": "Delivers a complete feature across browser, server and database, deciding where logic lives and keeping the layers consistent with each other.",
      "competency": "web",
      "prerequisites": [
        "sw.nextjs",
        "sw.sql-querying"
      ],
      "related": [
        "sw.authentication-authorization",
        "sw.rest-api-implementation"
      ]
    },
    {
      "id": "sw.web-performance",
      "name": "Web performance",
      "summary": "Measures and improves page speed: Core Web Vitals, loading and rendering behaviour, bundle size, image and font handling and caching, verified with measurement.",
      "competency": "web",
      "prerequisites": [
        "sw.html-css",
        "sw.javascript-fundamentals"
      ],
      "related": [
        "sw.performance-engineering",
        "sw.nextjs"
      ]
    },
    {
      "id": "sw.web-accessibility",
      "name": "Web accessibility",
      "summary": "Implements accessible web pages: semantic HTML, keyboard operation, focus management, ARIA where needed and testing with assistive technology and audits.",
      "competency": "web",
      "prerequisites": [
        "sw.html-css"
      ],
      "related": [
        "sw.accessible-design",
        "sw.react"
      ]
    },
    {
      "id": "sw.mobile-development",
      "name": "Mobile application development",
      "summary": "Builds mobile apps: navigation, native device capabilities, offline and network behaviour, and packaging and releasing to app stores.",
      "competency": "web",
      "prerequisites": [
        "sw.javascript-fundamentals"
      ],
      "related": [
        "sw.mobile-ux",
        "sw.react"
      ]
    },
    {
      "id": "sw.authentication-authorization",
      "name": "Authentication and authorization",
      "summary": "Implements sign-in, sessions and tokens, password handling and permission checks, and separates who a user is from what they may do.",
      "competency": "security",
      "prerequisites": [
        "sw.rest-api-implementation"
      ],
      "related": [
        "sw.application-security",
        "sw.full-stack-development"
      ]
    },
    {
      "id": "sw.linux-command-line",
      "name": "Linux and the command line",
      "summary": "Works productively on Linux: the shell, files and permissions, processes, text tools, networking basics and writing small shell scripts.",
      "competency": "platform",
      "prerequisites": [],
      "related": [
        "sw.containers",
        "sw.cloud-fundamentals"
      ]
    },
    {
      "id": "sw.containers",
      "name": "Containers",
      "summary": "Packages and runs applications in containers: writing Dockerfiles, images and layers, networking, volumes and composing multi-service setups.",
      "competency": "platform",
      "prerequisites": [
        "sw.linux-command-line"
      ],
      "related": [
        "sw.ci-cd",
        "sw.cloud-fundamentals"
      ]
    },
    {
      "id": "sw.ci-cd",
      "name": "CI/CD",
      "summary": "Automates build, test and deployment pipelines so every change is verified and released repeatably, with sensible gates and rollback.",
      "competency": "platform",
      "prerequisites": [
        "sw.git-version-control",
        "sw.containers"
      ],
      "related": [
        "sw.software-testing",
        "sw.production-reliability"
      ]
    },
    {
      "id": "sw.cloud-fundamentals",
      "name": "Cloud fundamentals",
      "summary": "Uses cloud platforms: compute, storage, networking, identity and managed services, with an understanding of cost, regions and shared responsibility.",
      "competency": "platform",
      "prerequisites": [
        "sw.linux-command-line"
      ],
      "related": [
        "sw.serverless-architecture",
        "sw.containers"
      ]
    },
    {
      "id": "sw.serverless-architecture",
      "name": "Serverless architecture",
      "summary": "Designs and builds functions, event triggers and managed services, and understands cold starts, limits, statelessness and the trade-offs against long-running servers.",
      "competency": "platform",
      "prerequisites": [
        "sw.cloud-fundamentals"
      ],
      "related": [
        "sw.software-architecture",
        "sw.cloud-fundamentals"
      ]
    },
    {
      "id": "sw.production-reliability",
      "name": "Production reliability",
      "summary": "Keeps services healthy in production: monitoring and alerting, service-level objectives, incident response, capacity and blameless reviews.",
      "competency": "platform",
      "prerequisites": [
        "sw.ci-cd",
        "sw.cloud-fundamentals"
      ],
      "related": [
        "sw.performance-engineering",
        "sw.ci-cd"
      ]
    },
    {
      "id": "sw.software-testing",
      "name": "Software testing",
      "summary": "Tests software with unit, integration and end-to-end tests, chooses what is worth testing, and writes tests that fail when the behaviour is broken.",
      "competency": "quality",
      "prerequisites": [],
      "related": [
        "sw.ci-cd",
        "sw.ai-assisted-engineering"
      ]
    },
    {
      "id": "sw.performance-engineering",
      "name": "Performance engineering",
      "summary": "Finds and removes bottlenecks in services: profiling, load testing, query and algorithm cost, concurrency and capacity, always against measurements.",
      "competency": "quality",
      "prerequisites": [
        "sw.backend-development",
        "sw.sql-querying"
      ],
      "related": [
        "sw.web-performance",
        "sw.caching"
      ]
    },
    {
      "id": "sw.security-fundamentals",
      "name": "Security fundamentals",
      "summary": "Explains core security concepts: threat modelling, confidentiality, integrity and availability, cryptography basics, network and system hardening and common attacker techniques.",
      "competency": "security",
      "prerequisites": [
        "sw.linux-command-line"
      ],
      "related": [
        "sw.application-security",
        "sw.cloud-fundamentals"
      ]
    },
    {
      "id": "sw.application-security",
      "name": "Application security",
      "summary": "Finds and fixes web application vulnerabilities such as injection, broken access control and cross-site scripting, and applies the main industry guidance.",
      "competency": "security",
      "prerequisites": [
        "sw.security-fundamentals",
        "sw.authentication-authorization"
      ],
      "related": [
        "sw.secure-coding",
        "sw.web-accessibility"
      ]
    },
    {
      "id": "sw.secure-coding",
      "name": "Secure coding",
      "summary": "Writes code that resists attack by design: input validation, safe handling of secrets and dependencies, secure defaults, security testing and review.",
      "competency": "security",
      "prerequisites": [
        "sw.application-security"
      ],
      "related": [
        "sw.software-testing",
        "sw.backend-development"
      ]
    },
    {
      "id": "sw.ui-design",
      "name": "UI design",
      "summary": "Designs clear visual interfaces: layout, hierarchy, typography, colour and spacing, and applies them consistently.",
      "competency": "design",
      "prerequisites": [],
      "related": [
        "sw.figma-prototyping",
        "sw.accessible-design"
      ]
    },
    {
      "id": "sw.ux-design",
      "name": "UX design",
      "summary": "Designs experiences around user goals: flows, information architecture, wireframes and the reasoning behind each design decision.",
      "competency": "design",
      "prerequisites": [],
      "related": [
        "sw.user-research",
        "sw.interaction-design"
      ]
    },
    {
      "id": "sw.figma-prototyping",
      "name": "Figma and prototyping",
      "summary": "Builds designs and interactive prototypes in Figma using components, auto layout and variables so they can be tested and handed to engineers.",
      "competency": "design",
      "prerequisites": [
        "sw.ui-design"
      ],
      "related": [
        "sw.design-systems",
        "sw.interaction-design"
      ]
    },
    {
      "id": "sw.interaction-design",
      "name": "Interaction design",
      "summary": "Designs how an interface responds: states, feedback, transitions, input patterns and microinteractions that make behaviour predictable.",
      "competency": "design",
      "prerequisites": [
        "sw.ux-design",
        "sw.ui-design"
      ],
      "related": [
        "sw.mobile-ux",
        "sw.usability-testing"
      ]
    },
    {
      "id": "sw.design-systems",
      "name": "Design systems",
      "summary": "Builds and maintains a shared library of tokens, components and usage guidance so teams design and build consistently.",
      "competency": "design",
      "prerequisites": [
        "sw.ui-design",
        "sw.figma-prototyping"
      ],
      "related": [
        "sw.react",
        "sw.accessible-design"
      ]
    },
    {
      "id": "sw.mobile-ux",
      "name": "Mobile UX",
      "summary": "Designs for phones: touch targets, navigation patterns, small-screen layout, connectivity and platform conventions.",
      "competency": "design",
      "prerequisites": [
        "sw.interaction-design"
      ],
      "related": [
        "sw.mobile-development",
        "sw.accessible-design"
      ]
    },
    {
      "id": "sw.accessible-design",
      "name": "Accessible design",
      "summary": "Designs inclusively: contrast and colour, readable type, target size, focus and reading order, and alternatives for people with different abilities.",
      "competency": "design",
      "prerequisites": [
        "sw.ui-design"
      ],
      "related": [
        "sw.web-accessibility",
        "sw.design-systems"
      ]
    },
    {
      "id": "sw.product-design",
      "name": "Product design",
      "summary": "Takes a problem from discovery to a validated solution: framing the problem, exploring options, prototyping, testing and defining what to build.",
      "competency": "design",
      "prerequisites": [
        "sw.ux-design",
        "sw.interaction-design"
      ],
      "related": [
        "sw.user-research",
        "sw.usability-testing"
      ]
    },
    {
      "id": "sw.ai-product-design",
      "name": "AI product design",
      "summary": "Designs products that use AI: setting expectations, showing uncertainty and sources, handling errors, keeping humans in control and testing the experience with users.",
      "competency": "design",
      "prerequisites": [
        "sw.product-design"
      ],
      "related": [
        "sw.ai-assisted-engineering",
        "sw.product-design"
      ]
    },
    {
      "id": "sw.user-research",
      "name": "User research",
      "summary": "Plans and runs research with users, interviews and surveys, and turns what was observed into findings that separate evidence from assumption.",
      "competency": "research",
      "prerequisites": [],
      "related": [
        "sw.ux-design",
        "sw.usability-testing"
      ]
    },
    {
      "id": "sw.usability-testing",
      "name": "Usability testing",
      "summary": "Tests designs with real users: writing tasks, moderating sessions, recording observations and rating the severity of problems found.",
      "competency": "research",
      "prerequisites": [
        "sw.user-research"
      ],
      "related": [
        "sw.interaction-design",
        "sw.product-design"
      ]
    },
    {
      "id": "sw.system-design",
      "name": "System design",
      "summary": "Designs systems at scale: components, data flow, storage, queues, caching, consistency and failure, with the trade-offs made explicit.",
      "competency": "architecture",
      "prerequisites": [
        "sw.backend-development",
        "sw.database-design"
      ],
      "related": [
        "sw.software-architecture",
        "sw.caching"
      ]
    },
    {
      "id": "sw.software-architecture",
      "name": "Software architecture",
      "summary": "Structures software for change: modules and boundaries, patterns such as layering and event-driven design, and recording decisions and their trade-offs.",
      "competency": "architecture",
      "prerequisites": [
        "sw.backend-development"
      ],
      "related": [
        "sw.system-design",
        "sw.software-testing"
      ]
    },
    {
      "id": "sw.api-design",
      "name": "API design",
      "summary": "Designs APIs consumers can rely on: resource modelling, naming, versioning, error contracts, idempotency and documentation.",
      "competency": "architecture",
      "prerequisites": [
        "sw.rest-api-implementation"
      ],
      "related": [
        "sw.rest-api-implementation",
        "sw.software-architecture"
      ]
    },
    {
      "id": "sw.open-source-contribution",
      "name": "Open-source contribution",
      "summary": "Contributes to open-source projects: reading an unfamiliar codebase, following contribution guides, making focused changes and handling review.",
      "competency": "architecture",
      "prerequisites": [
        "sw.git-version-control"
      ],
      "related": [
        "sw.git-version-control",
        "sw.software-testing"
      ]
    },
    {
      "id": "sw.ai-assisted-engineering",
      "name": "AI-assisted engineering",
      "summary": "Uses AI coding tools to work faster while remaining accountable: framing tasks, reviewing and testing generated code and recognising the failures of these tools.",
      "competency": "architecture",
      "prerequisites": [
        "sw.software-testing",
        "sw.git-version-control"
      ],
      "related": [
        "sw.secure-coding",
        "sw.ai-product-design"
      ]
    }
  ],
  "roles": [
    {
      "id": "backend-engineer",
      "name": "Backend engineer",
      "family": "Engineering",
      "summary": "Builds and runs server-side services, APIs and the databases behind them.",
      "requirements": [
        {
          "skill": "sw.python-programming",
          "importance": "core",
          "target": "demonstrated",
          "why": "Backend services in this framework are written in Python, so fluent, working code is the base of the role."
        },
        {
          "skill": "sw.backend-development",
          "importance": "core",
          "target": "demonstrated",
          "why": "The role is building services that validate input, apply rules and persist data; this is shown by a working service."
        },
        {
          "skill": "sw.rest-api-implementation",
          "importance": "core",
          "target": "demonstrated",
          "why": "Other teams and clients consume the work through HTTP APIs, so a tested API must be delivered."
        },
        {
          "skill": "sw.sql-querying",
          "importance": "core",
          "target": "assessed",
          "why": "Almost every service reads and writes relational data and the engineer must write correct queries."
        },
        {
          "skill": "sw.database-design",
          "importance": "important",
          "target": "assessed",
          "why": "Schema choices decide whether data stays correct and fast as the product grows."
        },
        {
          "skill": "sw.postgresql-operations",
          "importance": "important",
          "target": "practised",
          "why": "Production databases need indexes, transactions and migrations handled with care."
        },
        {
          "skill": "sw.authentication-authorization",
          "importance": "important",
          "target": "assessed",
          "why": "Services must tell users apart and enforce what each may do."
        },
        {
          "skill": "sw.api-design",
          "importance": "important",
          "target": "assessed",
          "why": "Stable naming, error contracts and versioning keep API consumers from breaking."
        },
        {
          "skill": "sw.software-testing",
          "importance": "important",
          "target": "assessed",
          "why": "Changes to shared services need automated tests to be made safely."
        },
        {
          "skill": "sw.git-version-control",
          "importance": "important",
          "target": "assessed",
          "why": "Team work and code review run through Git."
        },
        {
          "skill": "sw.caching",
          "importance": "supporting",
          "target": "practised",
          "why": "Caches reduce load on databases, and the engineer must know the staleness risk they bring."
        },
        {
          "skill": "sw.performance-engineering",
          "importance": "supporting",
          "target": "practised",
          "why": "Slow endpoints and queries must be found by measurement rather than guesswork."
        },
        {
          "skill": "sw.containers",
          "importance": "supporting",
          "target": "practised",
          "why": "Services are normally shipped and run as containers."
        },
        {
          "skill": "sw.ci-cd",
          "importance": "supporting",
          "target": "practised",
          "why": "Changes reach production through automated pipelines that the engineer must be able to read and use."
        }
      ]
    },
    {
      "id": "full-stack-engineer",
      "name": "Full-stack engineer",
      "family": "Engineering",
      "summary": "Delivers features across the browser, server and database of a web product.",
      "requirements": [
        {
          "skill": "sw.full-stack-development",
          "importance": "core",
          "target": "demonstrated",
          "why": "The role is shipping a whole feature through every layer, shown by a working application."
        },
        {
          "skill": "sw.nextjs",
          "importance": "core",
          "target": "assessed",
          "why": "Next.js is the framework this school teaches for full-stack web delivery."
        },
        {
          "skill": "sw.react",
          "importance": "core",
          "target": "assessed",
          "why": "Interfaces are built from React components."
        },
        {
          "skill": "sw.typescript",
          "importance": "core",
          "target": "assessed",
          "why": "Typed code keeps the browser and server layers consistent with each other."
        },
        {
          "skill": "sw.html-css",
          "importance": "important",
          "target": "assessed",
          "why": "Markup and layout underlie every interface the engineer ships."
        },
        {
          "skill": "sw.sql-querying",
          "importance": "important",
          "target": "assessed",
          "why": "Features need data read and written correctly from the database."
        },
        {
          "skill": "sw.authentication-authorization",
          "importance": "important",
          "target": "assessed",
          "why": "Sign-in and permission checks are part of nearly every product feature."
        },
        {
          "skill": "sw.rest-api-implementation",
          "importance": "important",
          "target": "assessed",
          "why": "The browser talks to the server through HTTP endpoints the engineer builds."
        },
        {
          "skill": "sw.git-version-control",
          "importance": "important",
          "target": "assessed",
          "why": "Team work and code review run through Git."
        },
        {
          "skill": "sw.software-testing",
          "importance": "important",
          "target": "practised",
          "why": "Features need tests so later changes do not silently break them."
        },
        {
          "skill": "sw.web-performance",
          "importance": "supporting",
          "target": "practised",
          "why": "Page speed affects every user and has to be measured."
        },
        {
          "skill": "sw.web-accessibility",
          "importance": "supporting",
          "target": "practised",
          "why": "Interfaces must work with keyboard and assistive technology."
        },
        {
          "skill": "sw.ci-cd",
          "importance": "supporting",
          "target": "practised",
          "why": "Releases go through automated pipelines."
        }
      ]
    },
    {
      "id": "frontend-engineer",
      "name": "Frontend engineer",
      "family": "Engineering",
      "summary": "Builds the interface layer of web products with a focus on quality, speed and accessibility.",
      "requirements": [
        {
          "skill": "sw.html-css",
          "importance": "core",
          "target": "demonstrated",
          "why": "Responsive, semantic markup and layout are the foundation of the role, shown in built pages."
        },
        {
          "skill": "sw.javascript-fundamentals",
          "importance": "core",
          "target": "assessed",
          "why": "Browser behaviour is written in JavaScript."
        },
        {
          "skill": "sw.typescript",
          "importance": "core",
          "target": "assessed",
          "why": "Typed components make larger interfaces safe to change."
        },
        {
          "skill": "sw.react",
          "importance": "core",
          "target": "demonstrated",
          "why": "The role builds component-based interfaces, evidenced by a working React application."
        },
        {
          "skill": "sw.nextjs",
          "importance": "important",
          "target": "assessed",
          "why": "Production React applications are commonly built on a routing and rendering framework such as Next.js."
        },
        {
          "skill": "sw.web-accessibility",
          "importance": "important",
          "target": "assessed",
          "why": "Interfaces must be operable by keyboard and assistive technology."
        },
        {
          "skill": "sw.web-performance",
          "importance": "important",
          "target": "assessed",
          "why": "Load speed and responsiveness are measured and improved by the frontend engineer."
        },
        {
          "skill": "sw.software-testing",
          "importance": "important",
          "target": "practised",
          "why": "Component and end-to-end tests protect interface behaviour."
        },
        {
          "skill": "sw.git-version-control",
          "importance": "important",
          "target": "assessed",
          "why": "Team work and code review run through Git."
        },
        {
          "skill": "sw.design-systems",
          "importance": "supporting",
          "target": "practised",
          "why": "Reusable components and tokens keep interfaces consistent with the design."
        },
        {
          "skill": "sw.ui-design",
          "importance": "supporting",
          "target": "practised",
          "why": "Understanding visual hierarchy and spacing helps translate designs accurately."
        },
        {
          "skill": "sw.mobile-development",
          "importance": "supporting",
          "target": "learning",
          "why": "Frontend engineers are often asked to carry web skills onto phones."
        }
      ]
    },
    {
      "id": "devops-engineer",
      "name": "DevOps engineer",
      "family": "Operations",
      "summary": "Builds the delivery pipelines and platforms that run software reliably.",
      "requirements": [
        {
          "skill": "sw.linux-command-line",
          "importance": "core",
          "target": "demonstrated",
          "why": "Servers and build machines run Linux and the engineer works there daily."
        },
        {
          "skill": "sw.containers",
          "importance": "core",
          "target": "demonstrated",
          "why": "Applications are packaged and run as containers."
        },
        {
          "skill": "sw.ci-cd",
          "importance": "core",
          "target": "demonstrated",
          "why": "The role is building pipelines that test and release changes automatically."
        },
        {
          "skill": "sw.cloud-fundamentals",
          "importance": "core",
          "target": "assessed",
          "why": "Infrastructure runs on cloud platforms."
        },
        {
          "skill": "sw.production-reliability",
          "importance": "core",
          "target": "assessed",
          "why": "Keeping services healthy through monitoring and incident response is central to the role."
        },
        {
          "skill": "sw.git-version-control",
          "importance": "important",
          "target": "assessed",
          "why": "Pipelines and infrastructure definitions live in Git."
        },
        {
          "skill": "sw.python-automation",
          "importance": "important",
          "target": "assessed",
          "why": "Automation scripts remove repetitive operational work."
        },
        {
          "skill": "sw.security-fundamentals",
          "importance": "important",
          "target": "practised",
          "why": "Platforms must be hardened and operated with security in mind."
        },
        {
          "skill": "sw.serverless-architecture",
          "importance": "supporting",
          "target": "practised",
          "why": "Some workloads run better as functions and managed services."
        },
        {
          "skill": "sw.software-testing",
          "importance": "supporting",
          "target": "practised",
          "why": "Pipelines run tests, so the engineer must understand what they prove."
        }
      ]
    },
    {
      "id": "security-engineer-foundations",
      "name": "Security engineer (foundations)",
      "family": "Security",
      "summary": "Entry-level security engineering: finding and preventing weaknesses in applications and systems.",
      "requirements": [
        {
          "skill": "sw.security-fundamentals",
          "importance": "core",
          "target": "demonstrated",
          "why": "Threat modelling and core security concepts are the base for all other security work."
        },
        {
          "skill": "sw.application-security",
          "importance": "core",
          "target": "demonstrated",
          "why": "Finding and fixing web application vulnerabilities is the central day-to-day task."
        },
        {
          "skill": "sw.secure-coding",
          "importance": "core",
          "target": "assessed",
          "why": "Prevention in code is cheaper than detection later."
        },
        {
          "skill": "sw.authentication-authorization",
          "importance": "important",
          "target": "assessed",
          "why": "Broken authentication and access control are common serious flaws."
        },
        {
          "skill": "sw.linux-command-line",
          "importance": "important",
          "target": "assessed",
          "why": "Security tools and servers are used from the shell."
        },
        {
          "skill": "sw.cloud-fundamentals",
          "importance": "supporting",
          "target": "practised",
          "why": "Misconfigured cloud services are a frequent source of exposure."
        },
        {
          "skill": "sw.python-automation",
          "importance": "supporting",
          "target": "practised",
          "why": "Scripts automate scanning and analysis."
        },
        {
          "skill": "sw.software-testing",
          "importance": "supporting",
          "target": "practised",
          "why": "Security checks should be expressed as repeatable tests."
        },
        {
          "skill": "sw.git-version-control",
          "importance": "supporting",
          "target": "assessed",
          "why": "Code review and fixes are done through Git."
        },
        {
          "skill": "sw.containers",
          "importance": "supporting",
          "target": "practised",
          "why": "Images and runtime configuration are a security surface."
        }
      ]
    },
    {
      "id": "product-designer",
      "name": "Product designer",
      "family": "Design",
      "summary": "Designs digital products from problem framing through tested, buildable interfaces.",
      "requirements": [
        {
          "skill": "sw.ui-design",
          "importance": "core",
          "target": "demonstrated",
          "why": "Clear visual interfaces are the core output of the role."
        },
        {
          "skill": "sw.ux-design",
          "importance": "core",
          "target": "assessed",
          "why": "Flows and structure determine whether people can reach their goals."
        },
        {
          "skill": "sw.interaction-design",
          "importance": "core",
          "target": "demonstrated",
          "why": "States, feedback and transitions are specified for every design."
        },
        {
          "skill": "sw.figma-prototyping",
          "importance": "core",
          "target": "demonstrated",
          "why": "Prototypes are how designs are tested and handed to engineers."
        },
        {
          "skill": "sw.product-design",
          "importance": "core",
          "target": "assessed",
          "why": "The role owns the path from problem to validated solution."
        },
        {
          "skill": "sw.design-systems",
          "importance": "important",
          "target": "assessed",
          "why": "Shared components keep large products consistent."
        },
        {
          "skill": "sw.accessible-design",
          "importance": "important",
          "target": "assessed",
          "why": "Designs must work for people with different abilities."
        },
        {
          "skill": "sw.user-research",
          "importance": "important",
          "target": "practised",
          "why": "Design decisions should rest on evidence from users."
        },
        {
          "skill": "sw.usability-testing",
          "importance": "important",
          "target": "practised",
          "why": "Prototypes are tested with users before they are built."
        },
        {
          "skill": "sw.mobile-ux",
          "importance": "supporting",
          "target": "practised",
          "why": "Many products are used mainly on phones."
        },
        {
          "skill": "sw.ai-product-design",
          "importance": "supporting",
          "target": "practised",
          "why": "More products now include AI features with their own design problems."
        }
      ]
    },
    {
      "id": "ux-researcher",
      "name": "UX researcher",
      "family": "Design",
      "summary": "Finds out what users need and whether designs work, and reports it as evidence.",
      "requirements": [
        {
          "skill": "sw.user-research",
          "importance": "core",
          "target": "demonstrated",
          "why": "Planning and running studies and reporting findings is the role."
        },
        {
          "skill": "sw.usability-testing",
          "importance": "core",
          "target": "demonstrated",
          "why": "Testing designs with users is a main research method."
        },
        {
          "skill": "sw.ux-design",
          "importance": "core",
          "target": "assessed",
          "why": "Researchers must understand the design decisions they are testing."
        },
        {
          "skill": "sw.interaction-design",
          "importance": "important",
          "target": "practised",
          "why": "Understanding states and flows is needed to test them and interpret what is seen."
        },
        {
          "skill": "sw.product-design",
          "importance": "supporting",
          "target": "practised",
          "why": "Findings must connect to product decisions."
        },
        {
          "skill": "sw.accessible-design",
          "importance": "supporting",
          "target": "practised",
          "why": "Studies should include people with different abilities."
        },
        {
          "skill": "sw.ai-product-design",
          "importance": "supporting",
          "target": "learning",
          "why": "Research increasingly covers AI-powered experiences."
        },
        {
          "skill": "sw.mobile-ux",
          "importance": "supporting",
          "target": "learning",
          "why": "Studies often cover mobile contexts."
        }
      ]
    },
    {
      "id": "software-architect-foundations",
      "name": "Software architect (foundations)",
      "family": "Architecture",
      "summary": "Entry-level architecture work: structuring systems, APIs and data for change and scale.",
      "requirements": [
        {
          "skill": "sw.software-architecture",
          "importance": "core",
          "target": "demonstrated",
          "why": "Structuring software and recording design decisions is the role."
        },
        {
          "skill": "sw.system-design",
          "importance": "core",
          "target": "demonstrated",
          "why": "Designing components, data flow and failure behaviour at scale is the main task."
        },
        {
          "skill": "sw.api-design",
          "importance": "core",
          "target": "assessed",
          "why": "Contracts between components are designed and versioned deliberately."
        },
        {
          "skill": "sw.database-design",
          "importance": "important",
          "target": "assessed",
          "why": "Data models are among the hardest decisions to change later."
        },
        {
          "skill": "sw.backend-development",
          "importance": "important",
          "target": "assessed",
          "why": "Architects must be able to build what they propose."
        },
        {
          "skill": "sw.software-testing",
          "importance": "important",
          "target": "assessed",
          "why": "Testability is a property of the architecture."
        },
        {
          "skill": "sw.performance-engineering",
          "importance": "important",
          "target": "practised",
          "why": "Architectural choices set performance limits."
        },
        {
          "skill": "sw.caching",
          "importance": "supporting",
          "target": "practised",
          "why": "Caches are a common scaling tool with consistency costs."
        },
        {
          "skill": "sw.cloud-fundamentals",
          "importance": "supporting",
          "target": "practised",
          "why": "Systems are deployed on cloud platforms."
        },
        {
          "skill": "sw.serverless-architecture",
          "importance": "supporting",
          "target": "practised",
          "why": "Function-based designs are one option architects must weigh."
        },
        {
          "skill": "sw.application-security",
          "importance": "supporting",
          "target": "practised",
          "why": "Security is a design constraint."
        },
        {
          "skill": "sw.ai-assisted-engineering",
          "importance": "supporting",
          "target": "practised",
          "why": "AI tools change how designs are built and reviewed."
        }
      ]
    },
    {
      "id": "data-engineer-foundations",
      "name": "Data engineer (foundations)",
      "family": "Data",
      "summary": "Entry-level data engineering: moving, storing and preparing data reliably.",
      "requirements": [
        {
          "skill": "sw.sql-querying",
          "importance": "core",
          "target": "demonstrated",
          "why": "SQL is the main language for shaping and checking data."
        },
        {
          "skill": "sw.python-programming",
          "importance": "core",
          "target": "assessed",
          "why": "Pipelines are commonly written in Python."
        },
        {
          "skill": "sw.data-pipelines",
          "importance": "core",
          "target": "demonstrated",
          "why": "Building reliable extract, transform and load jobs is the role."
        },
        {
          "skill": "sw.database-design",
          "importance": "important",
          "target": "assessed",
          "why": "Warehouse and operational schemas are designed by the engineer."
        },
        {
          "skill": "sw.postgresql-operations",
          "importance": "important",
          "target": "assessed",
          "why": "PostgreSQL is a widely used store that must be operated properly."
        },
        {
          "skill": "sw.python-automation",
          "importance": "important",
          "target": "assessed",
          "why": "Scheduling and scripting handle repeated data jobs."
        },
        {
          "skill": "sw.git-version-control",
          "importance": "important",
          "target": "assessed",
          "why": "Pipeline code is reviewed and versioned in Git."
        },
        {
          "skill": "sw.python-advanced",
          "importance": "supporting",
          "target": "practised",
          "why": "Larger pipelines need more structured Python."
        },
        {
          "skill": "sw.linux-command-line",
          "importance": "supporting",
          "target": "practised",
          "why": "Jobs run on Linux servers."
        },
        {
          "skill": "sw.containers",
          "importance": "supporting",
          "target": "practised",
          "why": "Pipelines are commonly packaged as containers."
        },
        {
          "skill": "sw.cloud-fundamentals",
          "importance": "supporting",
          "target": "practised",
          "why": "Data platforms are commonly run on the cloud."
        },
        {
          "skill": "sw.software-testing",
          "importance": "supporting",
          "target": "practised",
          "why": "Pipeline logic and data checks must be tested."
        }
      ]
    }
  ]
};
