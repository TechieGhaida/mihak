import { authorityFor, type AuthorityStatus } from "./authority";
import { controlsOf, type ControlSet } from "./controls";
import { grantCovers, grantFault } from "./delegation";
import type { Branch, Category, Company, Policy, RequestFacts, Role, Rule } from "./types";
import { requestIssue, type Issue } from "./validate";

/** Everything besides the policy that decides an answer. */
export interface Context {
  company: Company;
  controls: ControlSet;
  /** Date the answer is for, as YYYY-MM-DD. Delegation grants depend on it. */
  on: string;
  /** People who are away. They sign nothing, but their own requests still need signing. */
  away?: string[];
  /** Count grants that are waiting for the release approval. Off by default. */
  proposedGrants?: boolean;
}

export interface Seat {
  role: Role;
  personId?: string;
  for?: string;
}

/**
 * completes: every order of signing allowed by the system reaches the end.
 * can_dead_end: it can finish, but an unlucky choice of signer leaves a later step with nobody.
 * blocked: it can never finish. unknown: the engine cannot judge it.
 */
export type FeasibilityStatus = "completes" | "can_dead_end" | "blocked" | "unknown";
export type BlockKind = "no_approver" | "self_only" | "same_person" | "dead_end";
export interface Feasibility {
  status: FeasibilityStatus;
  kind?: BlockKind;
  role?: Role;
  /** For a dead end: the signatures that lead to it. */
  witness?: Seat[];
  reason?: Issue["code"];
}

export type ViolationKind = "self_approval" | "repeated_approver" | "missing_authority" | "too_few_approvals" | "unauthorized_signer" | "unverified_authority";
export interface Violation {
  controlId: string;
  level: "mandatory" | "advisory";
  kind: ViolationKind;
  role?: Role;
  /** A way it can really happen, when it depends on who signs. */
  witness?: Seat[];
}

/** Somebody from another branch who could sign, and whether their authority to do so is on record. */
export interface OutsideSigner {
  personId: string;
  role: Role;
  status: AuthorityStatus;
}

/** Two separate answers about one request. Neither can stand in for the other. */
export interface Evaluation {
  steps: Seat[];
  feasibility: Feasibility;
  violations: Violation[];
  /** Controls that cannot be judged because an authority is not on record. Neither met nor broken. */
  unverified: Violation[];
  outside: OutsideSigner[];
}

export const completes = (e: Evaluation) => e.feasibility.status === "completes";
export const breaksMandatory = (e: Evaluation) => e.violations.some((v) => v.level === "mandatory");
export const unverifiedMandatory = (e: Evaluation) => e.unverified.some((v) => v.level === "mandatory");
/** Finishes in every order, breaks no mandatory control, and leaves none of them unknown. */
export const sound = (e: Evaluation) => completes(e) && !breaksMandatory(e) && !unverifiedMandatory(e);

interface Scope { above: number; branches?: Branch[]; categories?: Category[] }
export const inScope = (s: Scope, r: RequestFacts, branch: Branch) =>
  r.amount > s.above && (!s.branches || s.branches.includes(branch)) && (!s.categories || s.categories.includes(r.category));

export interface Candidate {
  personId: string;
  for?: string;
  /** Set only for a signature given outside the signer's own branch. */
  authority?: AuthorityStatus;
}
const RANK: Record<AuthorityStatus, number> = { authorized: 0, unknown: 1, not_authorized: 2 };
const seatOf = (c: Candidate) => (c.for ? { personId: c.personId, for: c.for } : { personId: c.personId });
export interface Step { role: Role; reach: Rule["reach"]; pool: Candidate[] }

/** The signatures a policy asks for, in the company's signing order, with everyone entitled to give each. */
export function requiredSteps(policy: Policy, ctx: Context, r: RequestFacts): Step[] {
  const { company, controls, on, away = [], proposedGrants } = ctx;
  const branch = company.people.find((p) => p.id === r.requesterId)!.branch;
  const matching = policy.rules.filter((rule) => inScope(rule, r, branch));
  const grants = away.length
    ? (policy.delegations ?? []).filter((g) => away.includes(g.delegator) && !away.includes(g.delegate) && grantCovers(g, r, branch) && !grantFault(g, company, controls, on, proposedGrants))
    : [];
  return company.roles.flatMap(({ id: role }) => {
    const forRole = matching.filter((m) => m.role === role);
    if (forRole.length === 0) return [];
    // If two rules ask for the same role, the stricter reach wins.
    const reach = forRole.some((m) => m.reach === "branch") ? "branch" : "company";
    const seats = company.people.filter((p) => p.roles.includes(role)).flatMap((p): (Candidate & { branch: Branch })[] =>
      away.includes(p.id)
        // The delegate keeps their own identity and signs in the absent person's branch.
        ? grants.filter((g) => g.delegator === p.id && g.role === role).map((g) => ({ personId: g.delegate, for: p.id, branch: p.branch }))
        : [{ personId: p.id, branch: p.branch }]);
    const local = seats.filter((s) => s.branch === branch);
    // A deputy has the authority of the person they stand in for, never more.
    const others = seats.filter((s) => s.branch !== branch)
      .map((s) => ({ ...s, authority: authorityFor(company, s.for ?? s.personId, role, r, branch) }))
      .sort((a, b) => RANK[a.authority] - RANK[b.authority]);
    const pool = (reach === "branch" ? local : [...local, ...others]).map(({ branch: _, ...c }): Candidate => c);
    return [{ role, reach, pool }];
  });
}

/** Both the signer and whoever they sign for count as having taken part. */
const parties = (c: Candidate) => (c.for ? [c.personId, c.for] : [c.personId]);
const LIMIT = 50_000;
class TooComplex extends Error {}

export interface Exploration {
  feasibility: Feasibility;
  plan?: Candidate[];
  selfApproval?: Seat[];
  repeated?: Seat[];
  /** Every signer from another branch on a route that can finish, with one way it happens. */
  outside?: (OutsideSigner & { witness: Seat[] })[];
}

/**
 * Looks at every order of signing the workflow system would allow, starting
 * after `prior` signatures. It asks three things: can it finish, can it get
 * stuck on the way, and can it finish with a signature that breaks separation
 * of duties. Only the first question is about one convenient assignment.
 */
export function explore(steps: Step[], requesterId: string, policy: Policy, ctx: Context, prior: string[] = []): Exploration {
  const { requesterCannotApprove: noSelf, distinctApprovers: distinct } = policy.enforcement;
  let work = 0;
  const isSelf = (c: Candidate) => parties(c).includes(requesterId);
  const isRepeat = (c: Candidate, used: string[]) => parties(c).some((p) => used.includes(p));
  const allowed = (c: Candidate, used: string[], self: boolean, twice: boolean) => !(self && isSelf(c)) && !(twice && isRepeat(c, used));
  const join = (used: string[], c: Candidate) => [...new Set([...used, ...parties(c)])].sort();

  const search = (self: boolean, twice: boolean, end = steps.length) => {
    const seen = new Map<string, boolean>();
    const can = (i: number, used: string[]): boolean => {
      if (i >= end) return true;
      const key = `${i}|${twice ? used.join() : ""}`;
      const known = seen.get(key);
      if (known !== undefined) return known;
      if (++work > LIMIT) throw new TooComplex();
      const ok = steps[i]!.pool.some((c) => allowed(c, used, self, twice) && can(i + 1, join(used, c)));
      seen.set(key, ok);
      return ok;
    };
    return can;
  };
  const planWith = (self: boolean, twice: boolean): Candidate[] | undefined => {
    const can = search(self, twice);
    if (!can(0, prior)) return undefined;
    const plan: Candidate[] = [];
    let used = prior;
    for (let i = 0; i < steps.length; i++) {
      const c = steps[i]!.pool.find((x) => allowed(x, used, self, twice) && can(i + 1, join(used, x)))!;
      plan.push(c);
      used = join(used, c);
    }
    return plan;
  };
  const named = (path: Candidate[]): Seat[] => path.map((c, i) => ({ role: steps[i]!.role, ...seatOf(c) }));
  const firstUnfillable = (from: number, used: string[]) => {
    for (let end = from + 1; end <= steps.length; end++) if (!search(noSelf, distinct, end)(from, used)) return steps[end - 1]!.role;
    return steps.at(-1)!.role;
  };

  try {
    const can = search(noSelf, distinct);
    if (!can(0, prior)) {
      const empty = steps.find((s) => s.pool.length === 0);
      const self = noSelf ? steps.find((s) => s.pool.every(isSelf)) : undefined;
      const feasibility: Feasibility = empty
        ? { status: "blocked", kind: "no_approver", role: empty.role }
        : self ? { status: "blocked", kind: "self_only", role: self.role }
        : { status: "blocked", kind: "same_person", role: firstUnfillable(0, prior) };
      return { feasibility };
    }
    // Show the safest plan. Whether an unsafe one is possible is a separate question below.
    const out: Exploration = { feasibility: { status: "completes" }, plan: planWith(true, true) ?? planWith(noSelf, distinct) };
    const visited = new Set<string>();
    const walk = (i: number, used: string[], path: Candidate[]) => {
      const key = `${i}|${used.join()}`;
      if (i >= steps.length || visited.has(key)) return;
      visited.add(key);
      if (++work > LIMIT) throw new TooComplex();
      for (const c of steps[i]!.pool) {
        if (!allowed(c, used, noSelf, distinct)) continue;
        const next = join(used, c);
        const taken = [...path, c];
        if (!can(i + 1, next)) {
          if (ctx.company.workflow.assignment === "any_eligible" && out.feasibility.status === "completes")
            out.feasibility = { status: "can_dead_end", kind: "dead_end", role: firstUnfillable(i + 1, next), witness: named(taken) };
          continue;
        }
        if (isSelf(c)) out.selfApproval ??= named(taken);
        if (isRepeat(c, used)) out.repeated ??= named(taken);
        if (c.authority) {
          const { role } = steps[i]!;
          const personId = c.for ?? c.personId;
          out.outside ??= [];
          if (!out.outside.some((o) => o.personId === personId && o.role === role)) out.outside.push({ personId, role, status: c.authority, witness: named(taken) });
        }
        walk(i + 1, next, taken);
      }
    };
    walk(0, prior, []);
    return out;
  } catch (e) {
    if (e instanceof TooComplex) return { feasibility: { status: "unknown", reason: "too_complex" } };
    throw e;
  }
}

/** Judge one set of required roles against the controls. Nothing here reads a control setting from the policy. */
export function violationsOf(roles: Role[], found: Pick<Exploration, "selfApproval" | "repeated" | "outside">, ctx: Context, r: RequestFacts): Violation[] {
  const { company, controls } = ctx;
  const branch = company.people.find((p) => p.id === r.requesterId)!.branch;
  const out: Violation[] = [];
  if (found.selfApproval)
    for (const c of controlsOf(controls, "requester_cannot_approve"))
      out.push({ controlId: c.id, level: c.level, kind: "self_approval", role: found.selfApproval.at(-1)?.role, witness: found.selfApproval });
  if (found.repeated)
    for (const c of controlsOf(controls, "distinct_approvers"))
      out.push({ controlId: c.id, level: c.level, kind: "repeated_approver", role: found.repeated.at(-1)?.role, witness: found.repeated });
  for (const c of controlsOf(controls, "minimum_approvals"))
    if (inScope(c.rule, r, branch) && roles.length < c.rule.count) out.push({ controlId: c.id, level: c.level, kind: "too_few_approvals" });
  for (const c of controlsOf(controls, "required_authority"))
    if (inScope(c.rule, r, branch) && !c.rule.anyOf.some((role) => roles.includes(role)))
      out.push({ controlId: c.id, level: c.level, kind: "missing_authority", role: c.rule.anyOf[0] });
  out.push(...authorityFaults(found, ctx, "not_authorized", "unauthorized_signer"));
  return out;
}

/** One entry per role with a signer of this status. An unknown authority is kept apart from a broken control. */
function authorityFaults(found: Pick<Exploration, "outside">, { controls }: Context, status: AuthorityStatus, kind: ViolationKind): Violation[] {
  const byRole = new Map((found.outside ?? []).filter((o) => o.status === status).reverse().map((o) => [o.role, o]));
  return controlsOf(controls, "signing_authority").flatMap((c) => [...byRole.values()].map((o) => ({ controlId: c.id, level: c.level, kind, role: o.role, witness: o.witness })));
}
export const unverifiedOf = (found: Pick<Exploration, "outside">, ctx: Context) => authorityFaults(found, ctx, "unknown", "unverified_authority");

/** The whole meaning of a policy for one request. */
export function evaluate(policy: Policy, ctx: Context, r: RequestFacts): Evaluation {
  const reason = requestIssue(r, ctx.company);
  if (reason) return { steps: [], feasibility: { status: "unknown", reason }, violations: [], unverified: [], outside: [] };
  const steps = requiredSteps(policy, ctx, r);
  const found = explore(steps, r.requesterId, policy, ctx);
  return {
    steps: steps.map((s, i) => ({ role: s.role, ...(found.plan?.[i] && seatOf(found.plan[i])) })),
    feasibility: found.feasibility,
    violations: violationsOf(steps.map((s) => s.role), found, ctx, r),
    unverified: unverifiedOf(found, ctx),
    outside: (found.outside ?? []).map(({ witness: _, ...o }) => o),
  };
}
