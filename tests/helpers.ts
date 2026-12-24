import { applyOps, CONTROLS, contextOn, type Category, type Company, type Context, type Control, type ControlSet, type Op, type Person, type Policy, type RequestFacts, type Role, type Rule } from "../src/engine";
import current from "../policies/current.json";
import proposedFile from "../policies/proposed.json";

export const TODAY = "2026-12-23";
export const CTX = contextOn(TODAY);
export const PROPOSED = proposedFile as Policy;
export const CURRENT = current as Policy;
/** The proposed policy with its one-step repair. */
export const FIXED = applyOps(PROPOSED, [{ type: "set_reach", ruleId: "R2", reach: "company" }]);
export const edit = (p: Policy, ...ops: Op[]) => applyOps(p, ops);

export const person = (id: string, branch: string, roles: Role[] = [], canRequest = false): Person => ({ id, branch, roles, canRequest });
export const rule = (id: string, role: Role, above: number, reach: Rule["reach"] = "company", more: Partial<Rule> = {}): Rule => ({ id, role, above, reach, ...more });
export const policy = (rules: Rule[], more: Partial<Policy> = {}): Policy => ({ version: 1, enforcement: { requesterCannotApprove: true, distinctApprovers: true }, rules, ...more });
export const control = (id: string, r: Control["rule"], level: Control["level"] = "mandatory"): Control => ({ id, level, owner: "test", title: { en: id }, rule: r });
export const SOD = [control("SOD-1", { kind: "requester_cannot_approve" }), control("SOD-2", { kind: "distinct_approvers" })];

/** A small company with nothing in common with the demonstration one. */
export function tiny(people: Person[], roles: Role[], over: { categories?: Category[]; assignment?: Company["workflow"]["assignment"]; controls?: Control[]; authority?: Company["authority"] } = {}): Context {
  const named = (ids: string[]) => ids.map((id) => ({ id, label: { en: id } }));
  const company: Company = {
    id: "tiny", version: 1, currency: "USD", minorUnits: 2,
    roles: named(roles).map((r) => ({ ...r, reach: "company" as const })),
    branches: named([...new Set(people.map((p) => p.branch))]),
    categories: named(over.categories ?? ["any"]),
    workflow: { assignment: over.assignment ?? "any_eligible" },
    release: { authors: [], approvers: [] },
    people,
    ...(over.authority ? { authority: over.authority } : {}),
  };
  const controls: ControlSet = { company: "tiny", version: 1, controls: over.controls ?? SOD };
  return { company, controls, on: TODAY };
}
export const ask = (requesterId: string, amount = 100, category = "any"): RequestFacts => ({ requesterId, amount, category });
export const withControls = (ctx: Context, change: (c: Control[]) => Control[]): Context => ({ ...ctx, controls: { ...ctx.controls, controls: change(ctx.controls.controls) } });
export { CONTROLS };

export function random(seed: number) {
  let s = seed;
  const next = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const int = (n: number) => Math.floor(next() * n);
  const pick = <T,>(xs: readonly T[]) => xs[int(xs.length)]!;
  const some = <T,>(xs: readonly T[], p: number) => xs.filter(() => next() < p);
  return { next, int, pick, some, chance: (p: number) => next() < p };
}
