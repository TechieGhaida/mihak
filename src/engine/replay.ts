import { route } from "./route";
import type { OpenRequest, Person, Policy, PurchaseRequest, Role, Route } from "./types";

export interface Replayed {
  request: PurchaseRequest;
  before: Route;
  after: Route;
  changed: boolean;
}

export interface Impact {
  rows: Replayed[];
  changed: number;
  blocked: number;
  /** Signatures per person over the replayed year. */
  load: { personId: string; before: number; after: number }[];
  /** Mean change in waiting days per request, from each role's past median. */
  addedDays: number;
}

const signature = (r: Route) => r.outcome + r.steps.map((s) => s.role).join(">");

function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** Run last year's requests through both policies. `draftOrg` lets the draft side run with someone away. */
export function replay(base: Policy, draft: Policy, org: Person[], history: PurchaseRequest[], draftOrg = org): Impact {
  const waits = new Map<Role, number[]>();
  for (const h of history) for (const s of h.signatures) waits.set(s.role, [...(waits.get(s.role) ?? []), s.waitDays]);
  const overall = median([...waits.values()].flat());
  const wait = new Map<Role, number>();
  const waitFor = (role: Role) => {
    if (!wait.has(role)) wait.set(role, waits.has(role) ? median(waits.get(role)!) : overall);
    return wait.get(role)!;
  };
  const days = (r: Route) => r.steps.reduce((sum, s) => sum + waitFor(s.role), 0);

  const load = new Map(org.map((p) => [p.id, { personId: p.id, before: 0, after: 0 }]));
  let delta = 0;
  let finished = 0;
  const rows = history.map((request) => {
    const before = route(base, org, request);
    const after = route(draft, draftOrg, request);
    for (const s of before.steps) if (s.personId) load.get(s.personId)!.before++;
    for (const s of after.steps) if (s.personId) load.get(s.personId)!.after++;
    if (before.outcome !== "stuck" && after.outcome !== "stuck") {
      delta += days(after) - days(before);
      finished++;
    }
    return { request, before, after, changed: signature(before) !== signature(after) };
  });
  return {
    rows,
    changed: rows.filter((r) => r.changed).length,
    blocked: rows.filter((r) => r.after.outcome === "stuck").length,
    load: [...load.values()].filter((l) => l.before || l.after).sort((a, b) => b.after - a.after),
    addedDays: finished ? delta / finished : 0,
  };
}

export type Move = "keep" | "move";
export interface Transition {
  request: OpenRequest;
  /** Roles still to sign if the request stays on its own version. */
  remainingIfKept: Role[];
  remainingIfMoved: Role[];
  /** Moving would leave it stuck or uncontrolled. */
  moveBlocked: boolean;
  same: boolean;
  advice: Move;
}

/**
 * What should happen to requests that are already in flight?
 * A request keeps the version it started under unless moving is safe and
 * nobody has signed yet, so no manager is asked to redo finished work.
 */
export function planTransitions(versions: Policy[], draft: Policy, org: Person[], open: OpenRequest[]): Transition[] {
  return open.map((request) => {
    const own = versions.find((v) => v.version === request.policyVersion);
    if (!own) throw new Error(`Missing policy version ${request.policyVersion}`);
    const signed = new Set(request.signatures.map((s) => s.role));
    const left = (r: Route) => r.steps.map((s) => s.role).filter((role) => !signed.has(role));
    const now = route(own, org, request);
    const next = route(draft, org, request);
    const remainingIfKept = left(now);
    const remainingIfMoved = left(next);
    const moveBlocked = next.outcome !== "ok";
    const same = !moveBlocked && now.outcome === "ok" && remainingIfKept.join() === remainingIfMoved.join();
    const advice: Move = !moveBlocked && (now.outcome !== "ok" || signed.size === 0) ? "move" : "keep";
    return { request, remainingIfKept, remainingIfMoved, moveBlocked, same, advice };
  });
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
 * inside a week, each part under the limit but the sum above it.
 */
export function findSplits(base: Policy, draft: Policy, role: Role, history: PurchaseRequest[], windowDays = 7): SplitGroup[] {
  const limit = (p: Policy) => p.rules.find((r) => r.role === role && !r.branches && !r.categories)?.above;
  const threshold = limit(base);
  if (!threshold) return [];
  const draftLimit = limit(draft) ?? Infinity;
  const byPair = new Map<string, PurchaseRequest[]>();
  for (const h of history)
    if (h.amount <= threshold) {
      const k = `${h.requesterId}|${h.supplier}`;
      byPair.set(k, [...(byPair.get(k) ?? []), h]);
    }
  const groups: SplitGroup[] = [];
  for (const list of byPair.values()) {
    list.sort((a, b) => a.day - b.day);
    for (let i = 0; i < list.length; ) {
      const requests = list.slice(i).filter((r) => r.day - list[i]!.day <= windowDays);
      const total = requests.reduce((s, r) => s + r.amount, 0);
      if (requests.length > 1 && total > threshold) {
        groups.push({ requests, total, threshold, caughtByDraft: requests.some((r) => r.amount > draftLimit) });
        i += requests.length;
      } else i++;
    }
  }
  return groups.sort((a, b) => b.total - a.total);
}
