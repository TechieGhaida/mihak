import type { Branch, Category, Label, Role } from "./types";

/**
 * What must hold whatever the approval policy says. Controls live in their own
 * versioned file per company. No policy field and no edit operation can reach them.
 */
export type ControlRule =
  | { kind: "requester_cannot_approve" }
  | { kind: "distinct_approvers" }
  | { kind: "minimum_approvals"; above: number; count: number; branches?: Branch[]; categories?: Category[] }
  | { kind: "required_authority"; above: number; anyOf: Role[]; branches?: Branch[]; categories?: Category[] }
  | { kind: "signing_authority" }
  | { kind: "delegation_limits"; maxDays: number; allowed: Record<Role, Role[]> }
  | { kind: "absence_cover"; away: number };

export interface Control {
  id: string;
  /** mandatory: a violation always blocks release. advisory: a named person has to accept it. */
  level: "mandatory" | "advisory";
  owner: string;
  title: Label;
  rule: ControlRule;
}

export interface ControlSet {
  /** Must match the company it is used with. */
  company: string;
  version: number;
  controls: Control[];
}

type Of<K extends ControlRule["kind"]> = Control & { rule: Extract<ControlRule, { kind: K }> };
export const controlsOf = <K extends ControlRule["kind"]>(set: ControlSet, kind: K) =>
  set.controls.filter((c): c is Of<K> => c.rule.kind === kind);

/** Amounts at which some control starts to apply. */
export const controlCuts = (set: ControlSet) => set.controls.flatMap(({ rule }) => ("above" in rule ? [rule.above] : []));
