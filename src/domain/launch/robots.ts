/**
 * robots.txt handling for the career ingestion adapter (RFC 9309 semantics). Pure.
 *
 * The adapter only fetches a page when the host's robots.txt allows it for our user agent. Outcomes of fetching robots.txt itself:
 *   2xx           parse it
 *   4xx           no robots file: allowed (RFC 9309 section 2.3.1.3)
 *   5xx, network  unreachable: NOT allowed (section 2.3.1.4), the page is skipped and retried on a later run
 */
export interface RobotsRules {
  groups: Array<{ agents: string[]; rules: Array<{ allow: boolean; path: string }> }>;
}

export function parseRobots(text: string): RobotsRules {
  const groups: RobotsRules["groups"] = [];
  let current: RobotsRules["groups"][number] | null = null;
  let lastWasAgent = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;
    const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = m[1]!.toLowerCase();
    const value = m[2]!.trim();
    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if (key === "allow" || key === "disallow") {
      lastWasAgent = false;
      if (current) current.rules.push({ allow: key === "allow", path: value });
    } else lastWasAgent = false;
  }
  return { groups };
}

const toRegex = (pattern: string): RegExp => {
  const anchored = pattern.endsWith("$");
  const body = (anchored ? pattern.slice(0, -1) : pattern).replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`);
};

/** Whether `path` (with query) may be fetched by `agent`. The most specific matching rule wins; Allow wins a tie; no match allows. */
export function robotsAllows(rules: RobotsRules, agent: string, path: string): boolean {
  const name = agent.toLowerCase();
  const specific = rules.groups.filter((g) => g.agents.some((a) => a !== "*" && name.includes(a)));
  const groups = specific.length ? specific : rules.groups.filter((g) => g.agents.includes("*"));
  let best: { allow: boolean; len: number } | null = null;
  for (const g of groups) {
    for (const r of g.rules) {
      if (!r.path) continue; // an empty Disallow allows everything
      if (toRegex(r.path).test(path) && (!best || r.path.length > best.len || (r.path.length === best.len && r.allow))) best = { allow: r.allow, len: r.path.length };
    }
  }
  return best ? best.allow : true;
}

export type RobotsOutcome = { kind: "rules"; rules: RobotsRules } | { kind: "none" } | { kind: "unreachable" };

/** The decision for one page given what fetching robots.txt returned. */
export function robotsDecision(outcome: RobotsOutcome, agent: string, path: string): { allowed: boolean; why: string } {
  if (outcome.kind === "unreachable") return { allowed: false, why: "robots.txt could not be fetched, so the page is skipped" };
  if (outcome.kind === "none") return { allowed: true, why: "the host has no robots.txt" };
  return robotsAllows(outcome.rules, agent, path) ? { allowed: true, why: "robots.txt allows this path" } : { allowed: false, why: "robots.txt disallows this path" };
}
