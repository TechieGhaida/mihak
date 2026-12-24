import { controlsOf, type ControlSet } from "./controls";
import type { Company, Delegation, Policy, RequestFacts } from "./types";

export type GrantFault = "revoked" | "not_approved" | "self_approved" | "same_person" | "delegator_lacks_role" | "role_not_allowed" | "too_long" | "outside_dates";

const days = (from: string, to: string) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;

/**
 * Why a grant gives no authority on a date, or undefined when it does.
 * `proposed` treats a grant still waiting for approval as if the release had approved it.
 */
export function grantFault(g: Delegation, company: Company, controls: ControlSet, on: string, proposed = false): GrantFault | undefined {
  if (g.revoked) return "revoked";
  if (g.delegator === g.delegate) return "same_person";
  if (!g.approvedBy && !proposed) return "not_approved";
  if (g.approvedBy === g.delegate) return "self_approved";
  // Only a role of one's own can be delegated, so a delegate can never pass it on.
  if (!company.people.find((p) => p.id === g.delegator)?.roles.includes(g.role)) return "delegator_lacks_role";
  const own = company.people.find((p) => p.id === g.delegate)?.roles ?? [];
  for (const { level, rule } of controlsOf(controls, "delegation_limits")) {
    if (level !== "mandatory") continue;
    if (!own.some((r) => rule.allowed[g.role]?.includes(r))) return "role_not_allowed";
    if (days(g.from, g.to) > rule.maxDays) return "too_long";
  }
  if (on < g.from || on > g.to) return "outside_dates";
  return undefined;
}

export const grantCovers = (g: Delegation, r: RequestFacts, branch: string) =>
  (g.limit === undefined || r.amount <= g.limit) &&
  (!g.branches || g.branches.includes(branch)) &&
  (!g.categories || g.categories.includes(r.category));

/** Grants that will not work as written. Dates are left out: a future grant is not a mistake. */
export function faultyGrants(policy: Policy, company: Company, controls: ControlSet, on: string): { grant: Delegation; fault: GrantFault }[] {
  return (policy.delegations ?? []).flatMap((grant) => {
    const fault = grantFault(grant, company, controls, on, true);
    return fault && fault !== "outside_dates" && fault !== "revoked" ? [{ grant, fault }] : [];
  });
}
