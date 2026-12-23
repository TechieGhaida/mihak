import { applyOps, type Op } from "./ops";
import { route } from "./route";
import { BRANCHES, type Person, type Policy } from "./types";
import { verify, type Finding } from "./verify";

export interface Repair {
  id: "reach_company" | "branch_manager_signs" | "guard_everything" | "restore_controls";
  ops: Op[];
  /** Problems this repair also clears besides the one it targets. */
  alsoFixes: number;
}

function candidates(f: Finding, draft: Policy): Pick<Repair, "id" | "ops">[] {
  const out: Pick<Repair, "id" | "ops">[] = [];
  const involved = draft.rules.filter(
    (r) => r.role === f.role && r.above < f.hi && (!r.branches || r.branches.includes(f.branch)),
  );
  if (f.kind === "unguarded") {
    const lowest = [...draft.rules].filter((r) => !r.branches && !r.categories).sort((a, b) => a.above - b.above)[0];
    out.push({
      id: "guard_everything",
      ops: lowest
        ? [{ type: "set_threshold", ruleId: lowest.id, above: 0 }]
        : [{ type: "add_rule", role: "manager", above: 0, reach: "branch" }],
    });
    return out;
  }
  if (involved.some((r) => r.reach === "branch"))
    out.push({ id: "reach_company", ops: involved.map((r) => ({ type: "set_reach", ruleId: r.id, reach: "company" })) });
  if (f.kind !== "self_only" && f.role !== "branch" && involved.length > 0)
    out.push({
      id: "branch_manager_signs",
      ops: involved.flatMap((r): Op[] => [
        { type: "set_branches", ruleId: r.id, branches: (r.branches ?? [...BRANCHES]).filter((b) => b !== f.branch) },
        { type: "add_rule", role: "branch", above: r.above, reach: "branch", branches: [f.branch], categories: r.categories },
      ]),
    });
  if (f.outcome === "unsafe") {
    const restore: Op[] = [
      { type: "set_control", control: "requesterCannotApprove", value: true },
      { type: "set_control", control: "distinctApprovers", value: true },
    ];
    out.push({ id: "restore_controls", ops: [...restore, ...(out[0]?.ops ?? [])] });
  }
  return out;
}

/** Suggest only repairs that were re-verified: the problem is gone and nothing new broke. */
export function repairsFor(f: Finding, base: Policy, draft: Policy, org: Person[], all: Finding[]): Repair[] {
  const known = new Set(all.map((x) => x.key));
  return candidates(f, draft).flatMap((c) => {
    const fixed = applyOps(draft, c.ops);
    if (f.cells.some((cell) => route(fixed, org, { amount: f.example.amount, category: cell.category, requesterId: cell.requester.id }).outcome !== "ok"))
      return [];
    const after = verify(base, fixed, org).findings;
    if (after.some((x) => x.key === f.key || !known.has(x.key))) return [];
    return [{ ...c, alsoFixes: all.length - after.length - 1 }];
  });
}
