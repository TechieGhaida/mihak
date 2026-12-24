import type { Branch, Company, RequestFacts, Role } from "./types";

/** not_authorized: the person has an entry for the role and it does not reach this request. unknown: there is no entry at all. */
export type AuthorityStatus = "authorized" | "not_authorized" | "unknown";

/** May this person sign in this role for a request raised in another branch? Holding the role is not an answer. */
export function authorityFor(company: Company, personId: string, role: Role, r: RequestFacts, branch: Branch): AuthorityStatus {
  const entries = (company.authority ?? []).filter((a) => a.personId === personId && a.role === role);
  if (entries.length === 0) return "unknown";
  return entries.some((a) => a.branches.includes(branch) && (!a.categories || a.categories.includes(r.category)) && (a.limit === undefined || r.amount <= a.limit))
    ? "authorized" : "not_authorized";
}
