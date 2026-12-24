import { controlsOf } from "./controls";
import { evaluate, type Context, type OutsideSigner } from "./evaluate";
import { applyOps, type Op } from "./ops";
import type { Branch, Policy, Role } from "./types";
import { cellsFor, inCell, problemsOf, sample, verify, type Finding } from "./verify";

/** A signature the repair needs from somebody in another branch. */
export type Reliance = Omit<OutsideSigner, "status"> & { branch: Branch };

export interface Repair {
  id: "reach_company" | "reach_branch" | "other_role_signs" | "guard_everything" | "restore_enforcement" | "add_authority";
  /** The role that would sign instead, for other_role_signs. */
  role?: Role;
  ops: Op[];
  /** Problems this repair also clears besides the one it targets. */
  alsoFixes: number;
  /** Recorded cross-branch authority the repair depends on. */
  relies: Reliance[];
  /** Authority nobody has recorded. If this is not empty the repair is a suggestion to investigate, not a verified repair. */
  needs: Reliance[];
}
export const isVerified = (r: Repair) => r.needs.length === 0;
export type RepairCandidate = Pick<Repair, "id" | "role" | "ops">;

/** What might clear a problem. Nothing here is checked yet. */
export function candidates(f: Finding, draft: Policy, { company, controls }: Context): RepairCandidate[] {
  const out: RepairCandidate[] = [];
  const top = Math.max(...f.bands.map(([, hi]) => hi));
  const involved = draft.rules.filter((r) => r.role === f.role && r.above < top && (!r.branches || r.branches.includes(f.branch)));
  const defaultReach = (role: Role) => company.roles.find((r) => r.id === role)?.reach ?? "branch";

  if (f.kind === "too_few_approvals") {
    const above = controlsOf(controls, "minimum_approvals").find((c) => c.id === f.controlId)?.rule.above ?? 0;
    const lowest = draft.rules.filter((r) => !r.branches && !r.categories).sort((a, b) => a.above - b.above)[0];
    if (lowest && lowest.above > above) out.push({ id: "guard_everything", ops: [{ type: "set_threshold", ruleId: lowest.id, above }] });
    for (const { id: role } of company.roles) out.push({ id: "guard_everything", ops: [{ type: "add_rule", role, above, reach: defaultReach(role) }] });
    return out;
  }
  if (f.kind === "missing_authority") {
    const rule = controlsOf(controls, "required_authority").find((c) => c.id === f.controlId)!.rule;
    for (const role of rule.anyOf) {
      const general = draft.rules.find((r) => r.role === role && r.above > rule.above && !r.branches && (!r.categories || rule.categories?.every((c) => r.categories!.includes(c))));
      if (general) out.push({ id: "add_authority", ops: [{ type: "set_threshold", ruleId: general.id, above: rule.above }] });
      out.push({ id: "add_authority", ops: [{ type: "add_rule", role, above: rule.above, reach: defaultReach(role), branches: rule.branches, categories: rule.categories }] });
    }
    return out;
  }

  const widen: Op[] = involved.filter((r) => r.reach === "branch").map((r) => ({ type: "set_reach", ruleId: r.id, reach: "company" }));
  if (f.kind === "self_approval" || f.kind === "repeated_approver") {
    const restore: Op[] = [
      { type: "set_enforcement", setting: "requesterCannotApprove", value: true },
      { type: "set_enforcement", setting: "distinctApprovers", value: true },
    ];
    out.push({ id: "restore_enforcement", ops: restore });
    if (widen.length) out.push({ id: "restore_enforcement", ops: [...restore, ...widen] });
    return out;
  }
  if (f.kind === "unauthorized_signer" || f.kind === "unverified_authority") {
    const narrow = involved.filter((r) => r.reach === "company");
    out.push({ id: "reach_branch", ops: narrow.map((r) => ({ type: "set_reach", ruleId: r.id, reach: "branch" })) });
    return out;
  }
  if (widen.length) out.push({ id: "reach_company", ops: widen });
  // Behind the first missing role there may be a second one, so also try opening every rule of this branch.
  const local = draft.rules.filter((r) => r.reach === "branch" && r.above < top && (!r.branches || r.branches.includes(f.branch)));
  if (local.length > widen.length) out.push({ id: "reach_company", ops: local.map((r) => ({ type: "set_reach", ruleId: r.id, reach: "company" })) });
  if (involved.length)
    for (const role of company.roles.map((r) => r.id).filter((id) => id !== f.role).reverse()) {
      if (!company.people.some((p) => p.branch === f.branch && p.roles.includes(role))) continue;
      out.push({
        id: "other_role_signs",
        role,
        ops: involved.flatMap((r): Op[] => {
          const rest = (r.branches ?? company.branches.map((b) => b.id)).filter((b) => b !== f.branch);
          return [
            rest.length ? { type: "set_branches", ruleId: r.id, branches: rest } : { type: "remove_rule", ruleId: r.id },
            { type: "add_rule", role, above: r.above, reach: "branch", branches: [f.branch], categories: r.categories },
          ];
        }),
      });
    }
  return out;
}

/**
 * Compare a candidate with the draft case by case, on a partition fine enough
 * for all three policies. Totals and group names cannot hide a case that got worse.
 * Cross-branch signers are collected whether or not a control asks for it: a
 * repair may never widen who signs on the strength of a role alone.
 */
export function compareCases(base: Policy, draft: Policy, fixed: Policy, ctx: Context, target: Finding): { unresolved: number; worse: number; signers: (Reliance & Pick<OutsideSigner, "status">)[] } {
  let unresolved = 0;
  let worse = 0;
  const signers = new Map<string, Reliance & Pick<OutsideSigner, "status">>();
  for (const cell of cellsFor([base, draft, fixed], ctx)) {
    const facts = sample(cell);
    const after = evaluate(fixed, ctx, facts);
    const now = evaluate(draft, ctx, facts);
    const before = new Set(problemsOf(now).map((p) => p.id));
    // An authority that is not on record is reported through `signers`, unless it is what the repair is for.
    const left = problemsOf(after).filter((p) => p.kind !== "unverified_authority" || target.kind === p.kind);
    const targeted = target.cells.some((c) => inCell(c, facts));
    for (const o of after.outside)
      if (targeted || !now.outside.some((x) => x.personId === o.personId && x.role === o.role)) {
        const key = [o.personId, o.role, cell.requester.branch, o.status].join("|");
        signers.set(key, { ...o, branch: cell.requester.branch });
      }
    const unknown = after.feasibility.status === "unknown";
    // A targeted case has to end up with nothing wrong of this sort, not merely with a different fault.
    if (targeted && (unknown || left.some((p) => (target.dimension === "feasibility" ? p.dimension === "feasibility" : p.controlId === target.controlId && (target.kind !== "unauthorized_signer" && target.kind !== "unverified_authority" || p.role === target.role))))) unresolved++;
    if (unknown || left.some((p) => !before.has(p.id))) worse++;
  }
  return { unresolved, worse, signers: [...signers.values()] };
}

/**
 * Suggest only repairs that clear every targeted case and harm none anywhere.
 * One that needs somebody without the authority is dropped. One whose authority
 * is not on record is returned with `needs` filled, after the verified ones.
 */
export function repairsFor(f: Finding, base: Policy, draft: Policy, ctx: Context, all: Finding[]): Repair[] {
  const out: Repair[] = [];
  const names = new Set<string>();
  for (const c of candidates(f, draft, ctx)) {
    const name = `${c.id}:${c.role ?? ""}`;
    if (names.has(name)) continue;
    const fixed = applyOps(draft, c.ops);
    const { unresolved, worse, signers } = compareCases(base, draft, fixed, ctx, f);
    if (unresolved || worse || signers.some((s) => s.status === "not_authorized")) continue;
    const after = verify(base, fixed, ctx);
    if (after.issues.length) continue;
    const left = new Set(after.findings.map((x) => x.key));
    const of = (status: OutsideSigner["status"]) => signers.filter((s) => s.status === status).map(({ status: _, ...s }): Reliance => s);
    names.add(name);
    out.push({ ...c, alsoFixes: all.filter((x) => x.key !== f.key && !left.has(x.key)).length, relies: of("authorized"), needs: of("unknown") });
  }
  return out.sort((a, b) => Number(isVerified(b)) - Number(isVerified(a)));
}
