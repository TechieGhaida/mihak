import { route } from "./route";
import { CATEGORIES, type Branch, type Category, type Person, type Policy, type ProblemKind, type RequestFacts, type Role } from "./types";

/**
 * A cell is a set of requests the policy cannot tell apart: same requester,
 * same category, and an amount between two neighbouring thresholds. The engine
 * only ever compares amounts with thresholds, so checking one request per cell
 * checks every request in it.
 */
export interface Cell {
  lo: number;
  hi: number;
  requester: Person;
  category: Category;
}

export function cellsFor(policies: Policy[], org: Person[]): Cell[] {
  const cuts = [...new Set([0, ...policies.flatMap((p) => p.rules.map((r) => r.above))])].sort((a, b) => a - b);
  const cells: Cell[] = [];
  for (const requester of org.filter((p) => p.canRequest))
    for (const category of CATEGORIES)
      cuts.forEach((lo, i) => cells.push({ lo, hi: cuts[i + 1] ?? Infinity, requester, category }));
  return cells;
}

export const sample = (c: Cell): RequestFacts => ({
  amount: Number.isFinite(c.hi) ? c.hi : c.lo + 1,
  category: c.category,
  requesterId: c.requester.id,
});

export const inCell = (c: Cell, r: RequestFacts) =>
  r.amount > c.lo && r.amount <= c.hi && r.category === c.category && r.requesterId === c.requester.id;

export interface Finding {
  key: string;
  kind: ProblemKind;
  outcome: "stuck" | "unsafe";
  role?: Role;
  branch: Branch;
  /** False when the current policy already has this problem for the same requests. */
  isNew: boolean;
  lo: number;
  hi: number;
  cells: Cell[];
  example: RequestFacts;
}

export interface Verification {
  cellCount: number;
  findings: Finding[];
}

/** Exhaustively check `draft`, marking which problems `base` already had. */
export function verify(base: Policy, draft: Policy, org: Person[]): Verification {
  const cells = cellsFor([base, draft], org);
  const groups = new Map<string, Finding>();
  for (const cell of cells) {
    const facts = sample(cell);
    const after = route(draft, org, facts);
    if (after.outcome === "ok" || !after.problem) continue;
    const before = route(base, org, facts);
    const isNew = !(
      before.outcome === after.outcome &&
      before.problem?.kind === after.problem.kind &&
      before.problem.role === after.problem.role
    );
    const { kind, role } = after.problem;
    const branch = cell.requester.branch;
    const key = [kind, after.outcome, role ?? "-", branch, isNew ? "new" : "old"].join(":");
    const g = groups.get(key);
    if (g) {
      g.cells.push(cell);
      g.lo = Math.min(g.lo, cell.lo);
      g.hi = Math.max(g.hi, cell.hi);
    } else {
      groups.set(key, { key, kind, outcome: after.outcome, role, branch, isNew, lo: cell.lo, hi: cell.hi, cells: [cell], example: facts });
    }
  }
  const findings = [...groups.values()].sort((a, b) => Number(b.isNew) - Number(a.isNew) || b.cells.length - a.cells.length);
  return { cellCount: cells.length, findings };
}
