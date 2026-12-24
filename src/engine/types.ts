/**
 * Roles, branches and categories are identifiers defined by the company file.
 * The engine knows none of them by name.
 */
export type Role = string;
export type Branch = string;
export type Category = string;
export type Label = Record<string, string>;

export interface Named {
  id: string;
  label: Label;
  /** How a memo may refer to it, in lower case and without Arabic diacritics. */
  words?: string[];
}

export interface Person {
  id: string;
  branch: Branch;
  roles: Role[];
  canRequest: boolean;
  label?: Label;
}

/**
 * Written permission to sign for other branches. A role alone covers the holder's
 * own branch and nothing else, so a missing entry means unknown, not allowed.
 */
export interface SigningAuthority {
  personId: string;
  role: Role;
  /** Other branches the person may sign for. */
  branches: Branch[];
  categories?: Category[];
  /** Highest amount covered. */
  limit?: number;
  /** The document that grants it. */
  source: string;
}

/** Everything specific to one organisation. A second company is a second file, not a code change. */
export interface Company {
  id: string;
  version: number;
  currency: string;
  /** Decimal places money may have. */
  minorUnits: number;
  /** In signing order. `reach` is the usual reach of a new rule for the role. */
  roles: (Named & { reach: Rule["reach"] })[];
  branches: Named[];
  categories: Named[];
  workflow: {
    /**
     * any_eligible: whoever is allowed may sign first, so an unlucky order can leave the last step with nobody.
     * reserved: the workflow system plans the signers ahead, so only the existence of a complete plan matters.
     */
    assignment: "any_eligible" | "reserved";
  };
  /** The role whose limit is studied for workload and split orders. */
  focusRole?: Role;
  release: { authors: string[]; approvers: string[] };
  people: Person[];
  authority?: SigningAuthority[];
}

/**
 * One line of the approval policy: "<role> signs anything above <above>".
 * Rules only ever add signatures, so a larger amount can never need fewer
 * controls than a smaller one.
 */
export interface Rule {
  id: string;
  role: Role;
  /** Exclusive lower bound. 0 means every request. */
  above: number;
  /** branch: only someone in the requester's branch. company: branch first, then anyone. */
  reach: "branch" | "company";
  branches?: Branch[];
  categories?: Category[];
}

/** What the workflow system itself prevents at run time. This describes the system, it does not decide what is allowed. */
export interface Enforcement {
  requesterCannotApprove: boolean;
  distinctApprovers: boolean;
}

/** Permission for one person to sign in another's place while that person is away. Dates are inclusive. */
export interface Delegation {
  delegator: string;
  delegate: string;
  role: Role;
  branches?: Branch[];
  categories?: Category[];
  /** Highest amount the delegate may sign. */
  limit?: number;
  from: string;
  to: string;
  /** Missing while the grant is only proposed. */
  approvedBy?: string;
  revoked?: boolean;
}

export interface Policy {
  version: number;
  enforcement: Enforcement;
  rules: Rule[];
  delegations?: Delegation[];
}

export interface RequestFacts {
  amount: number;
  category: Category;
  requesterId: string;
}

export interface Signature {
  role: Role;
  personId: string;
  /** Set when the signer acted for somebody else. */
  for?: string;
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
  /** Set when it was moved, so earlier signatures followed another version's route. */
  movedFrom?: number;
}
