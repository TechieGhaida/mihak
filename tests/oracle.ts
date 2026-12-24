/**
 * A second, deliberately naive answer to the same questions, for small cases.
 * It imports types only. It lists every possible sequence of signers by plain
 * enumeration, with no pruning, no memory and no shared helper, so a mistake in
 * the engine has nothing here to hide behind.
 */
import type { Company, ControlSet, Policy, RequestFacts } from "../src/engine";

export interface Truth {
  roles: string[];
  status: "completes" | "can_dead_end" | "blocked";
  violated: string[];
  /** Controls with a possible signer whose authority nobody wrote down. */
  unsure: string[];
}
interface Seat { who: string; hat: string; paper: "fine" | "refused" | "nobody knows" }

const DAY = 24 * 60 * 60 * 1000;

function grantIsGood(company: Company, controls: ControlSet, g: NonNullable<Policy["delegations"]>[number], on: string): boolean {
  if (g.revoked === true || g.delegator === g.delegate || g.approvedBy === undefined || g.approvedBy === g.delegate) return false;
  const boss = company.people.find((p) => p.id === g.delegator);
  const deputy = company.people.find((p) => p.id === g.delegate);
  if (!boss || !deputy || boss.roles.indexOf(g.role) < 0) return false;
  if (Date.parse(on) < Date.parse(g.from) || Date.parse(on) > Date.parse(g.to)) return false;
  for (const c of controls.controls) {
    if (c.rule.kind !== "delegation_limits") continue;
    const length = Math.round((Date.parse(g.to) - Date.parse(g.from)) / DAY) + 1;
    if (length > c.rule.maxDays) return false;
    const list = c.rule.allowed[g.role] ?? [];
    if (deputy.roles.filter((r) => list.indexOf(r) >= 0).length === 0) return false;
  }
  return true;
}

export function truth(policy: Policy, company: Company, controls: ControlSet, on: string, r: RequestFacts, away: string[] = [], prior: string[] = []): Truth {
  const home = company.people.find((p) => p.id === r.requesterId)!.branch;
  const applies = (x: { above: number; branches?: string[]; categories?: string[] }) => {
    if (r.amount <= x.above) return false;
    if (x.branches && x.branches.indexOf(home) < 0) return false;
    if (x.categories && x.categories.indexOf(r.category) < 0) return false;
    return true;
  };
  const roles: string[] = [];
  const seats: Seat[][] = [];
  for (const role of company.roles) {
    const rules = policy.rules.filter((x) => x.role === role.id && applies(x));
    if (!rules.length) continue;
    roles.push(role.id);
    const localOnly = rules.filter((x) => x.reach === "branch").length > 0;
    const list: Seat[] = [];
    // Home needs no paper. Elsewhere, read the register line by line.
    const paperOf = (owner: string): Seat["paper"] => {
      if (company.people.find((x) => x.id === owner)!.branch === home) return "fine";
      let found = false;
      for (const line of company.authority ?? []) {
        if (line.personId !== owner || line.role !== role.id) continue;
        found = true;
        if (line.branches.indexOf(home) >= 0 && (line.categories === undefined || line.categories.indexOf(r.category) >= 0) && !(line.limit !== undefined && r.amount > line.limit)) return "fine";
      }
      return found ? "refused" : "nobody knows";
    };
    for (const p of company.people) {
      if (p.roles.indexOf(role.id) < 0) continue;
      if (localOnly && p.branch !== home) continue;
      if (away.indexOf(p.id) < 0) list.push({ who: p.id, hat: p.id, paper: paperOf(p.id) });
      else for (const g of policy.delegations ?? [])
        if (g.delegator === p.id && g.role === role.id && away.indexOf(g.delegate) < 0 && grantIsGood(company, controls, g, on) &&
          applies({ above: 0, branches: g.branches, categories: g.categories }) && (g.limit === undefined || r.amount <= g.limit)) list.push({ who: g.delegate, hat: p.id, paper: paperOf(p.id) });
    }
    seats.push(list);
  }

  // Every sequence of signers, good or bad, of every length up to the full route.
  let sequences: Seat[][] = [[]];
  const byLength: Seat[][][] = [sequences];
  for (const list of seats) {
    sequences = sequences.flatMap((s) => list.map((x) => [...s, x]));
    byLength.push(sequences);
  }
  const selfIn = (s: Seat[]) => s.some((x) => x.who === r.requesterId || x.hat === r.requesterId);
  const repeatIn = (s: Seat[]) => {
    const seen = new Set(prior);
    for (const x of s) {
      if (seen.has(x.who) || seen.has(x.hat)) return true;
      seen.add(x.who);
      seen.add(x.hat);
    }
    return false;
  };
  const permitted = (s: Seat[]) => !(policy.enforcement.requesterCannotApprove && selfIn(s)) && !(policy.enforcement.distinctApprovers && repeatIn(s));
  const full = byLength[seats.length]!.filter(permitted);
  const starts = (long: Seat[], short: Seat[]) => short.every((x, i) => long[i]!.who === x.who && long[i]!.hat === x.hat);

  let status: Truth["status"] = full.length ? "completes" : "blocked";
  if (full.length && company.workflow.assignment === "any_eligible")
    for (let n = 1; n < seats.length; n++)
      if (byLength[n]!.filter(permitted).some((s) => !full.some((f) => starts(f, s)))) status = "can_dead_end";

  const violated: string[] = [];
  const unsure: string[] = [];
  for (const c of controls.controls) {
    if (c.rule.kind === "requester_cannot_approve" && full.some(selfIn)) violated.push(c.id);
    if (c.rule.kind === "distinct_approvers" && full.some(repeatIn)) violated.push(c.id);
    if (c.rule.kind === "signing_authority") {
      seats.forEach((_, i) => {
        if (full.some((s) => s[i]!.paper === "refused")) violated.push(c.id);
        if (full.some((s) => s[i]!.paper === "nobody knows")) unsure.push(c.id);
      });
    }
    if (c.rule.kind === "minimum_approvals" && applies(c.rule) && roles.length < c.rule.count) violated.push(c.id);
    if (c.rule.kind === "required_authority" && applies(c.rule)) {
      const wanted = c.rule.anyOf;
      if (!roles.some((x) => wanted.indexOf(x) >= 0)) violated.push(c.id);
    }
  }
  return { roles, status, violated: violated.sort(), unsure: unsure.sort() };
}
