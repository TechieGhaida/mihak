import { controlsOf } from "./controls";
import { evaluate, sound, type Context } from "./evaluate";
import { applyOps } from "./ops";
import type { Delegation, Policy, PurchaseRequest, RequestFacts } from "./types";
import { cellsFor, inCell, sample, type Cell } from "./verify";

export interface Absence {
  personId: string;
  /** Last year's requests that would have stopped with nobody covering. */
  stopped: number;
  /** Kinds of request that would stop, whether or not they happened last year. */
  stoppedCells: number;
  /** The deputy named in the policy, if there is exactly one. */
  deputyId?: string;
  /** Whether the grants in the policy cover every case that works today. */
  covered: boolean;
  /** A covering grant still waits for approval. */
  proposed: boolean;
  /** Everyone who may cover alone under the controls, best first. Empty when no single person can. */
  suitable: string[];
}

const DAY = 86_400_000;
const plusDays = (on: string, n: number) => new Date(Date.parse(`${on}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

/** One proposed grant per role held, for a year or for the longest time the controls allow. */
export function grantsFor(personId: string, deputyId: string, ctx: Context): Delegation[] {
  const longest = Math.min(365, ...controlsOf(ctx.controls, "delegation_limits").map((c) => c.rule.maxDays));
  const roles = ctx.company.people.find((p) => p.id === personId)?.roles ?? [];
  return roles.map((role) => ({ delegator: personId, delegate: deputyId, role, from: ctx.on, to: plusDays(ctx.on, longest - 1) }));
}

const during = (ctx: Context, away: string[]): Context => ({ ...ctx, away, proposedGrants: true });

/** A kind of request that works today, and how many of last year's requests were of that kind. */
interface Case { facts: RequestFacts; past: number }

/** Every request of a case gets the same answer, so last year is counted once per case instead of being run again for every absence. */
function working(policy: Policy, ctx: Context, history: PurchaseRequest[]): Case[] {
  const byOwner = new Map<string, { cell: Cell; past: number }[]>();
  const key = (requesterId: string, category: string) => JSON.stringify([requesterId, category]);
  const all = cellsFor([policy], ctx).map((cell) => ({ cell, past: 0 }));
  for (const c of all) {
    const k = key(c.cell.requester.id, c.cell.category);
    byOwner.set(k, [...(byOwner.get(k) ?? []), c]);
  }
  const strays: Case[] = [];
  for (const r of history) {
    const home = byOwner.get(key(r.requesterId, r.category))?.find((c) => inCell(c.cell, r));
    if (home) home.past++;
    // Someone who used to raise requests and no longer may.
    else strays.push({ facts: r, past: 1 });
  }
  return [...all.map((c) => ({ facts: sample(c.cell), past: c.past })), ...strays].filter((c) => sound(evaluate(policy, ctx, c.facts)));
}
const pastOf = (cases: Case[]) => cases.reduce((n, c) => n + c.past, 0);

/** Send each approver away in turn and see what stops. A deputy counts only through a grant the controls accept. */
export function absenceTest(policy: Policy, ctx: Context, history: PurchaseRequest[]): Absence[] {
  const cases = working(policy, ctx, history);
  const signatures = new Map<string, number>();
  for (const c of cases) for (const s of evaluate(policy, ctx, c.facts).steps) signatures.set(s.personId!, (signatures.get(s.personId!) ?? 0) + c.past);
  const approvers = ctx.company.people.filter((p) => p.roles.length > 0);
  return approvers
    .map((person): Absence => {
      const away = during(ctx, [person.id]);
      const alone = applyOps(policy, [{ type: "set_delegations", from: [person.id], delegations: [] }]);
      const failing = (p: Policy, among: Case[]) => among.filter((c) => !sound(evaluate(p, away, c.facts)));
      const stops = failing(alone, cases);
      const suitable = approvers
        .filter((p) => p.id !== person.id && failing(applyOps(alone, [{ type: "set_delegations", from: [person.id], delegations: grantsFor(person.id, p.id, ctx) }]), stops).length === 0)
        // Someone in the same branch knows the work; after that, whoever signs least.
        .sort((a, b) =>
          Number(b.branch === person.branch) - Number(a.branch === person.branch) ||
          (signatures.get(a.id) ?? 0) - (signatures.get(b.id) ?? 0))
        .map((p) => p.id);
      const own = (policy.delegations ?? []).filter((d) => d.delegator === person.id && !d.revoked);
      const named = [...new Set(own.map((d) => d.delegate))];
      return {
        personId: person.id,
        stopped: pastOf(stops),
        stoppedCells: stops.length,
        ...(named.length === 1 ? { deputyId: named[0]! } : {}),
        covered: failing(policy, stops).length === 0,
        proposed: own.some((d) => !d.approvedBy),
        suitable,
      };
    })
    .filter((a) => a.stoppedCells > 0)
    .sort((a, b) => b.stopped - a.stopped || b.stoppedCells - a.stoppedCells);
}

export interface JointAbsence {
  people: string[];
  stopped: number;
  stoppedCells: number;
}

const COMBINATIONS = 2_000;
function* choose<T>(xs: T[], k: number, from = 0): Generator<T[]> {
  if (k === 0) yield [];
  else for (let i = from; i <= xs.length - k; i++) for (const rest of choose(xs, k - 1, i + 1)) yield [xs[i]!, ...rest];
}

/**
 * Several approvers away together, with the grants in the policy. Deputies are
 * approvers too, so groups in which a deputy is away as well are included.
 */
export function jointAbsences(policy: Policy, ctx: Context, history: PurchaseRequest[], size = 2): { tested: number; complete: boolean; stops: JointAbsence[] } {
  const involved = new Set([...ctx.company.people.filter((p) => p.roles.length).map((p) => p.id), ...(policy.delegations ?? []).map((d) => d.delegate)]);
  const cases = working(policy, ctx, history);
  const stops: JointAbsence[] = [];
  let tested = 0;
  for (const people of choose([...involved], size)) {
    if (tested === COMBINATIONS) return { tested, complete: false, stops };
    tested++;
    const away = during(ctx, people);
    const failing = cases.filter((c) => !sound(evaluate(policy, away, c.facts)));
    if (failing.length) stops.push({ people, stoppedCells: failing.length, stopped: pastOf(failing) });
  }
  return { tested, complete: true, stops: stops.sort((a, b) => b.stopped - a.stopped || b.stoppedCells - a.stoppedCells) };
}
