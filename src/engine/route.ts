import { ROLES, type Person, type Policy, type RequestFacts, type Role, type Route, type Rule } from "./types";

export function ruleMatches(rule: Rule, r: RequestFacts, branch: string): boolean {
  return (
    r.amount > rule.above &&
    (!rule.branches || (rule.branches as string[]).includes(branch)) &&
    (!rule.categories || rule.categories.includes(r.category))
  );
}

interface Step {
  role: Role;
  pool: Person[];
}

function requiredSteps(policy: Policy, org: Person[], r: RequestFacts, requester: Person): Step[] {
  const matching = policy.rules.filter((rule) => ruleMatches(rule, r, requester.branch));
  return ROLES.flatMap((role) => {
    const forRole = matching.filter((m) => m.role === role);
    if (forRole.length === 0) return [];
    const holders = org.filter((p) => p.roles.includes(role));
    const local = holders.filter((p) => p.branch === requester.branch);
    // If two rules ask for the same role, the stricter reach wins.
    const branchOnly = forRole.some((m) => m.reach === "branch");
    const pool = branchOnly ? local : [...local, ...holders.filter((p) => p.branch !== requester.branch)];
    return [{ role, pool }];
  });
}

/** Give every step a person, honouring the controls. Backtracks, so it finds an assignment if one exists. */
function assign(steps: Step[], requesterId: string, noSelf: boolean, distinct: boolean): string[] | null {
  const chosen: string[] = [];
  const walk = (i: number): boolean => {
    const step = steps[i];
    if (!step) return true;
    for (const p of step.pool) {
      if (noSelf && p.id === requesterId) continue;
      if (distinct && chosen.includes(p.id)) continue;
      chosen.push(p.id);
      if (walk(i + 1)) return true;
      chosen.pop();
    }
    return false;
  };
  return walk(0) ? chosen : null;
}

function diagnose(steps: Step[], requesterId: string): Route["problem"] {
  const empty = steps.find((s) => s.pool.length === 0);
  if (empty) return { kind: "no_approver", role: empty.role };
  const self = steps.find((s) => s.pool.every((p) => p.id === requesterId));
  if (self) return { kind: "self_only", role: self.role };
  // Everyone is available on their own, so the clash is between steps:
  // report the first step that cannot be added to the ones before it.
  const at = steps.findIndex((_, i) => !assign(steps.slice(0, i + 1), requesterId, true, true));
  return { kind: "same_person", role: steps[at]!.role };
}

/** The whole policy semantics live in this one pure function. */
export function route(policy: Policy, org: Person[], r: RequestFacts): Route {
  const requester = org.find((p) => p.id === r.requesterId);
  if (!requester) throw new Error(`Unknown requester ${r.requesterId}`);
  const steps = requiredSteps(policy, org, r, requester);
  if (steps.length === 0) return { steps: [], outcome: "unsafe", problem: { kind: "unguarded" } };

  const named = (people: string[] | null) => steps.map((s, i) => ({ role: s.role, personId: people?.[i] }));
  const safe = assign(steps, r.requesterId, true, true);
  if (safe) return { steps: named(safe), outcome: "ok" };

  const problem = diagnose(steps, r.requesterId);
  const { requesterCannotApprove, distinctApprovers } = policy.controls;
  const relaxed = assign(steps, r.requesterId, requesterCannotApprove, distinctApprovers);
  return relaxed
    ? { steps: named(relaxed), outcome: "unsafe", problem }
    : { steps: named(null), outcome: "stuck", problem };
}
