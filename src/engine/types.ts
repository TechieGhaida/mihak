export const ROLES = ["manager", "procurement", "branch", "finance", "ceo"] as const;
export type Role = (typeof ROLES)[number];
export const BRANCHES = ["dammam", "jubail", "ahsa"] as const;
export type Branch = (typeof BRANCHES)[number];
export const CATEGORIES = ["materials", "rental", "services", "it"] as const;
export type Category = (typeof CATEGORIES)[number];

/**
 * One line of the approval policy: "<role> signs anything above <above>".
 * Rules only ever add signatures, so a larger amount can never need fewer
 * controls than a smaller one.
 */
export interface Rule {
  id: string;
  role: Role;
  /** Exclusive lower bound in SAR. 0 means every request. */
  above: number;
  /** branch: only someone in the requester's branch. company: branch first, then anyone. */
  reach: "branch" | "company";
  branches?: Branch[];
  categories?: Category[];
}

export interface Controls {
  requesterCannotApprove: boolean;
  distinctApprovers: boolean;
}

export interface Policy {
  version: number;
  controls: Controls;
  rules: Rule[];
  /** Who signs for an approver while they are away: person id to deputy id. */
  deputies?: Record<string, string>;
}

export interface Person {
  id: string;
  branch: Branch;
  roles: Role[];
  canRequest: boolean;
}

export interface RequestFacts {
  amount: number;
  category: Category;
  requesterId: string;
}

export interface Signature {
  role: Role;
  personId: string;
  waitDays: number;
}

export interface PurchaseRequest extends RequestFacts {
  id: string;
  /** Day index inside the 365-day window. */
  day: number;
  supplier: string;
  signatures: Signature[];
}

export interface OpenRequest extends PurchaseRequest {
  /** The policy version this request started under. */
  policyVersion: number;
}

export type ProblemKind = "no_approver" | "self_only" | "same_person" | "unguarded";

export interface Route {
  steps: { role: Role; personId?: string }[];
  /** ok: safe. stuck: can never finish. unsafe: finishes by breaking separation of duties. */
  outcome: "ok" | "stuck" | "unsafe";
  problem?: { kind: ProblemKind; role?: Role };
}
