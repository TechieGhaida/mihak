import { breaksMandatory, evaluate, unverifiedMandatory, type Context, type Evaluation } from "./evaluate";
import type { Policy, PurchaseRequest, Role } from "./types";

/**
 * route: different roles, or a different answer. approver: the same roles, but
 * somebody else would sign. Both matter, so they are counted apart.
 */
export type Change = "none" | "approver" | "route";

export interface Replayed {
  request: PurchaseRequest;
  before: Evaluation;
  after: Evaluation;
  change: Change;
}

export interface Impact {
  rows: Replayed[];
  changed: number;
  approverChanged: number;
  /** Can never finish, or can get stuck on the way. */
  blocked: number;
  /** Breaks a mandatory control. A request can be counted here and in `blocked`. */
  violating: number;
  /** Cannot be judged: the requester left the company file, or a signer's authority is not on record. */
  unknown: number;
  /** Requests with at least one signer from outside the requester's branch. */
  crossBranch: { before: number; after: number };
  /** Signatures per person over the replayed year, on the plan the engine shows. */
  load: { personId: string; before: number; after: number }[];
  /** Mean change in waiting days per request that finishes, from each role's past median. Queues are not modelled. */
  addedDays: number;
}

const answer = (e: Evaluation) => [e.feasibility.status, [...e.violations, ...e.unverified].map((v) => v.controlId).join(), e.steps.map((s) => s.role).join(">")].join("|");
const signers = (e: Evaluation) => e.steps.map((s) => `${s.personId ?? ""}/${s.for ?? ""}`).join(">");
export const isStuck = (e: Evaluation) => e.feasibility.status === "blocked" || e.feasibility.status === "can_dead_end";

function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** Run last year's requests through both policies. `draftCtx` lets the draft side run with someone away or a changed company. */
export function replay(base: Policy, draft: Policy, ctx: Context, history: PurchaseRequest[], draftCtx = ctx): Impact {
  const waits = new Map<Role, number[]>();
  for (const h of history) for (const s of h.signatures) waits.set(s.role, [...(waits.get(s.role) ?? []), s.waitDays]);
  const overall = median([...waits.values()].flat());
  const wait = new Map([...waits].map(([role, xs]) => [role, median(xs)]));
  const days = (e: Evaluation) => e.steps.reduce((sum, s) => sum + (wait.get(s.role) ?? overall), 0);

  const people = new Map([...ctx.company.people, ...draftCtx.company.people].map((p) => [p.id, p]));
  const load = new Map([...people.keys()].map((personId) => [personId, { personId, before: 0, after: 0 }]));
  const crossBranch = { before: 0, after: 0 };
  let delta = 0;
  let finished = 0;
  const rows = history.map((request): Replayed => {
    const before = evaluate(base, ctx, request);
    const after = evaluate(draft, draftCtx, request);
    const home = people.get(request.requesterId)?.branch;
    for (const [side, e] of [["before", before], ["after", after]] as const) {
      for (const s of e.steps) if (s.personId) load.get(s.personId)![side]++;
      if (e.steps.some((s) => s.personId && people.get(s.for ?? s.personId)!.branch !== home)) crossBranch[side]++;
    }
    if (before.feasibility.status === "completes" && after.feasibility.status === "completes") {
      delta += days(after) - days(before);
      finished++;
    }
    const change: Change = answer(before) !== answer(after) ? "route" : signers(before) !== signers(after) ? "approver" : "none";
    return { request, before, after, change };
  });
  const count = (test: (r: Replayed) => boolean) => rows.filter(test).length;
  return {
    rows,
    changed: count((r) => r.change === "route"),
    approverChanged: count((r) => r.change === "approver"),
    blocked: count((r) => isStuck(r.after)),
    violating: count((r) => breaksMandatory(r.after)),
    unknown: count((r) => r.after.feasibility.status === "unknown" || unverifiedMandatory(r.after)),
    crossBranch,
    load: [...load.values()].filter((l) => l.before || l.after).sort((a, b) => b.after - a.after),
    addedDays: finished ? delta / finished : 0,
  };
}

export interface SplitGroup {
  requests: PurchaseRequest[];
  total: number;
  threshold: number;
  /** At least one part would now need this signature. */
  caughtByDraft: boolean;
}

/**
 * Orders that look split to stay under a limit: same requester, same supplier,
 * inside a week, each part under the limit but the sum above it. An indicator
 * for review, not evidence of intent.
 */
export function findSplits(base: Policy, draft: Policy, role: Role, history: PurchaseRequest[], minorUnits = 2, windowDays = 7): SplitGroup[] {
  const limit = (p: Policy) => p.rules.find((r) => r.role === role && !r.branches && !r.categories)?.above;
  const threshold = limit(base);
  if (!threshold) return [];
  const draftLimit = limit(draft) ?? Infinity;
  const unit = 10 ** minorUnits;
  const byPair = new Map<string, PurchaseRequest[]>();
  for (const h of history)
    if (h.amount <= threshold) {
      const k = JSON.stringify([h.requesterId, h.supplier]);
      byPair.set(k, [...(byPair.get(k) ?? []), h]);
    }
  const groups: SplitGroup[] = [];
  for (const list of byPair.values()) {
    list.sort((a, b) => a.day - b.day);
    for (let i = 0; i < list.length; ) {
      const requests = list.slice(i).filter((r) => r.day - list[i]!.day <= windowDays);
      // Added up in the smallest unit, so decimals cannot drift.
      const total = requests.reduce((s, r) => s + Math.round(r.amount * unit), 0) / unit;
      if (requests.length > 1 && total > threshold) {
        groups.push({ requests, total, threshold, caughtByDraft: requests.some((r) => r.amount > draftLimit) });
        i += requests.length;
      } else i++;
    }
  }
  return groups.sort((a, b) => b.total - a.total);
}
