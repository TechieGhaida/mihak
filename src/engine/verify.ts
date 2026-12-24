import { controlCuts } from "./controls";
import { faultyGrants, type GrantFault } from "./delegation";
import { evaluate, type BlockKind, type Context, type Evaluation, type ViolationKind } from "./evaluate";
import type { Branch, Category, Delegation, Person, Policy, RequestFacts, Role } from "./types";
import { validateCompany, validateControls, validatePolicy, type Issue } from "./validate";

/**
 * A case is a set of requests nothing in the model can tell apart: same
 * requester, same category, and an amount between two neighbouring limits.
 * Limits come from every policy compared, from the controls, and from the
 * delegation grants and signing authorities, so one request per case answers for all of them.
 */
export interface Cell {
  lo: number;
  hi: number;
  requester: Person;
  category: Category;
}

export function cellsFor(policies: Policy[], { company, controls }: Pick<Context, "company" | "controls">): Cell[] {
  const limits = policies.flatMap((p) => [...p.rules.map((r) => r.above), ...(p.delegations ?? []).flatMap((d) => d.limit ?? [])]);
  const cuts = [...new Set([0, ...limits, ...controlCuts(controls), ...(company.authority ?? []).flatMap((a) => a.limit ?? [])])].sort((a, b) => a - b);
  const cells: Cell[] = [];
  for (const requester of company.people.filter((p) => p.canRequest))
    for (const { id: category } of company.categories)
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

/** One thing wrong with one case. */
export interface Problem {
  id: string;
  /** unknown: a control that can be neither confirmed nor refuted with the data supplied. */
  dimension: "feasibility" | "compliance" | "unknown";
  kind: BlockKind | ViolationKind;
  role?: Role;
  controlId?: string;
  level: "mandatory" | "advisory";
}

export function problemsOf(e: Evaluation): Problem[] {
  const out: Problem[] = [];
  const { kind, role } = e.feasibility;
  if (kind) out.push({ id: `${kind}:${role ?? "-"}`, dimension: "feasibility", kind, role, level: "mandatory" });
  for (const v of e.violations) out.push({ id: `${v.controlId}:${v.kind}${v.kind === "unauthorized_signer" ? `:${v.role}` : ""}`, dimension: "compliance", kind: v.kind, role: v.role, controlId: v.controlId, level: v.level });
  for (const v of e.unverified) out.push({ id: `${v.controlId}:${v.kind}:${v.role}`, dimension: "unknown", kind: v.kind, role: v.role, controlId: v.controlId, level: v.level });
  return out;
}

export interface Finding extends Omit<Problem, "id"> {
  key: string;
  branch: Branch;
  /** False when the current policy already has this problem for the same requests. */
  isNew: boolean;
  /** Affected amounts as separate (lo, hi] ranges. They need not touch. */
  bands: [number, number][];
  cells: Cell[];
  example: RequestFacts;
}

export type Status = "pass" | "fail" | "unknown";

export interface Verification {
  /** What was looked at. No statement is made about anything outside it. */
  domain: { requesters: number; categories: number; bands: number; cells: number; undecided: number };
  /** Two answers, never merged. "fail" includes problems the current policy already has. */
  feasibility: Status;
  compliance: Status;
  findings: Finding[];
  faultyGrants: { grant: Delegation; fault: GrantFault }[];
  /** Input the engine could not interpret. Any entry makes both answers unknown. */
  issues: Issue[];
}

function joinBands(cells: Cell[]): [number, number][] {
  const out: [number, number][] = [];
  const each = [...new Map(cells.map((c) => [c.lo, [c.lo, c.hi] as [number, number]])).values()].sort((a, b) => a[0] - b[0]);
  for (const [lo, hi] of each) {
    const last = out.at(-1);
    if (last && last[1] === lo) last[1] = hi;
    else out.push([lo, hi]);
  }
  return out;
}

/** Everything that can be wrong with the inputs before a single case is looked at. */
export const inputIssues = (policies: Policy[], ctx: Context): Issue[] => {
  const about = [...validateCompany(ctx.company), ...validateControls(ctx.controls, ctx.company)];
  const own = policies.flatMap((p) => validatePolicy(p, ctx.company));
  const unique = new Map([...about, ...own].map((i) => [`${i.code}|${i.where}`, i]));
  return [...unique.values()];
};

/** Check `draft` on every case of the model, marking which problems `base` already had. */
export function verify(base: Policy, draft: Policy, ctx: Context): Verification {
  const issues = inputIssues([base, draft], ctx);
  if (issues.length)
    return { domain: { requesters: 0, categories: 0, bands: 0, cells: 0, undecided: 0 }, feasibility: "unknown", compliance: "unknown", findings: [], faultyGrants: [], issues };

  const cells = cellsFor([base, draft], ctx);
  const groups = new Map<string, Finding>();
  let undecided = 0;
  for (const cell of cells) {
    const facts = sample(cell);
    const after = evaluate(draft, ctx, facts);
    if (after.feasibility.status === "unknown") undecided++;
    const found = problemsOf(after);
    if (found.length === 0) continue;
    const before = new Set(problemsOf(evaluate(base, ctx, facts)).map((p) => p.id));
    for (const { id, ...problem } of found) {
      const isNew = !before.has(id);
      const branch = cell.requester.branch;
      const key = [id, branch, isNew ? "new" : "old"].join(":");
      const g = groups.get(key);
      if (g) g.cells.push(cell);
      else groups.set(key, { ...problem, key, branch, isNew, bands: [], cells: [cell], example: facts });
    }
  }
  const findings = [...groups.values()].sort((a, b) => Number(b.isNew) - Number(a.isNew) || b.cells.length - a.cells.length);
  for (const f of findings) f.bands = joinBands(f.cells);
  const unverified = findings.some((f) => f.dimension === "unknown" && f.level === "mandatory");
  const status = (dimension: "feasibility" | "compliance"): Status =>
    findings.some((f) => f.dimension === dimension && f.level === "mandatory") ? "fail" : undecided || (dimension === "compliance" && unverified) ? "unknown" : "pass";
  const requesters = ctx.company.people.filter((p) => p.canRequest).length;
  const categories = ctx.company.categories.length;
  return {
    domain: { requesters, categories, bands: cells.length / (requesters * categories), cells: cells.length, undecided },
    feasibility: status("feasibility"),
    compliance: status("compliance"),
    findings,
    faultyGrants: faultyGrants(draft, ctx.company, ctx.controls, ctx.on),
    issues,
  };
}
