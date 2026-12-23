import type { Branch, Category, Controls, Policy, Role, Rule } from "./types";

/** Every edit, whether from a drag, a repair or a memo, is one of these. */
export type Op =
  | { type: "set_threshold"; ruleId: string; above: number }
  | { type: "set_reach"; ruleId: string; reach: Rule["reach"] }
  | { type: "set_branches"; ruleId: string; branches: Branch[] }
  | { type: "add_rule"; role: Role; above: number; reach: Rule["reach"]; branches?: Branch[]; categories?: Category[] }
  | { type: "remove_rule"; ruleId: string }
  | { type: "set_deputies"; deputies: Record<string, string> }
  | { type: "set_control"; control: keyof Controls; value: boolean };

export function applyOps(policy: Policy, ops: Op[]): Policy {
  return ops.reduce(applyOp, policy);
}

function applyOp(p: Policy, op: Op): Policy {
  const edit = (id: string, change: Partial<Rule>) => {
    if (!p.rules.some((r) => r.id === id)) throw new Error(`Unknown rule ${id}`);
    return { ...p, rules: p.rules.map((r) => (r.id === id ? { ...r, ...change } : r)) };
  };
  switch (op.type) {
    case "set_threshold":
      return edit(op.ruleId, { above: op.above });
    case "set_reach":
      return edit(op.ruleId, { reach: op.reach });
    case "set_branches":
      return edit(op.ruleId, { branches: op.branches });
    case "remove_rule":
      return { ...p, rules: p.rules.filter((r) => r.id !== op.ruleId) };
    case "set_deputies":
      return { ...p, deputies: { ...p.deputies, ...op.deputies } };
    case "set_control":
      return { ...p, controls: { ...p.controls, [op.control]: op.value } };
    case "add_rule": {
      const next = Math.max(0, ...p.rules.map((r) => Number(r.id.slice(1)) || 0)) + 1;
      const rule: Rule = { id: `R${next}`, role: op.role, above: op.above, reach: op.reach };
      if (op.branches?.length) rule.branches = op.branches;
      if (op.categories?.length) rule.categories = op.categories;
      return { ...p, rules: [...p.rules, rule] };
    }
  }
}

const content = (p: Policy) => JSON.stringify([p.controls, p.rules, Object.entries(p.deputies ?? {}).sort()]);
export const samePolicy = (a: Policy, b: Policy) => content(a) === content(b);
