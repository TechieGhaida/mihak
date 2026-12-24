import type { Branch, Category, Delegation, Enforcement, Policy, Role, Rule } from "./types";

/** Every edit, whether from a drag, a repair or a memo, is one of these. None of them can change a control. */
export type Op =
  | { type: "set_threshold"; ruleId: string; above: number }
  | { type: "set_reach"; ruleId: string; reach: Rule["reach"] }
  | { type: "set_branches"; ruleId: string; branches: Branch[] }
  | { type: "add_rule"; role: Role; above: number; reach: Rule["reach"]; branches?: Branch[]; categories?: Category[] }
  | { type: "remove_rule"; ruleId: string }
  /** Replaces every grant given by the same people. An empty list for a person withdraws theirs. */
  | { type: "set_delegations"; from: string[]; delegations: Delegation[] }
  | { type: "set_enforcement"; setting: keyof Enforcement; value: boolean };

export function applyOps(policy: Policy, ops: Op[]): Policy {
  return ops.reduce(applyOp, policy);
}

function applyOp(p: Policy, op: Op): Policy {
  const edit = (id: string, change: (r: Rule) => Rule) => {
    if (!p.rules.some((r) => r.id === id)) throw new Error(`Unknown rule ${id}`);
    return { ...p, rules: p.rules.map((r) => (r.id === id ? change(r) : r)) };
  };
  switch (op.type) {
    case "set_threshold":
      return edit(op.ruleId, (r) => ({ ...r, above: op.above }));
    case "set_reach":
      return edit(op.ruleId, (r) => ({ ...r, reach: op.reach }));
    case "set_branches":
      // An empty list means every branch, as it does when a rule is added.
      return edit(op.ruleId, ({ branches: _, ...r }) => (op.branches.length ? { ...r, branches: op.branches } : r));
    case "remove_rule":
      return { ...p, rules: p.rules.filter((r) => r.id !== op.ruleId) };
    case "set_delegations":
      return { ...p, delegations: [...(p.delegations ?? []).filter((d) => !op.from.includes(d.delegator)), ...op.delegations] };
    case "set_enforcement":
      return { ...p, enforcement: { ...p.enforcement, [op.setting]: op.value } };
    case "add_rule": {
      const taken = new Set(p.rules.map((r) => r.id));
      let n = Math.max(0, ...p.rules.map((r) => Number(/^R(\d+)$/.exec(r.id)?.[1] ?? 0))) + 1;
      while (taken.has(`R${n}`)) n++;
      const rule: Rule = { id: `R${n}`, role: op.role, above: op.above, reach: op.reach };
      if (op.branches?.length) rule.branches = op.branches;
      if (op.categories?.length) rule.categories = op.categories;
      return { ...p, rules: [...p.rules, rule] };
    }
    default:
      throw new Error(`Unsupported edit ${(op as { type: string }).type}`);
  }
}

/** Text with sorted keys, so equal content always reads the same. */
export function canonical(x: unknown): string {
  return JSON.stringify(x, (_, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);
}
const content = (p: Policy) => canonical([p.enforcement, p.rules, (p.delegations ?? []).map(canonical).sort()]);
export const samePolicy = (a: Policy, b: Policy) => content(a) === content(b);
