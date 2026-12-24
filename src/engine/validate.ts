import type { ControlSet } from "./controls";
import type { Company, Policy, RequestFacts } from "./types";

/** Something the engine cannot interpret. It is reported as unknown and never treated as a pass. */
export interface Issue {
  code:
    | "missing_field" | "unsupported_field" | "bad_value" | "bad_amount" | "duplicate_id" | "empty_scope" | "controls_in_policy"
    | "unknown_role" | "unknown_branch" | "unknown_category" | "unknown_person" | "wrong_company" | "no_mandatory_controls" | "too_complex";
  where: string;
}

export const MAX_AMOUNT = 1_000_000_000_000;

/** Finite, not negative, inside the supported range, and with no more decimals than the currency has. */
export function isMoney(n: unknown, minorUnits: number): n is number {
  return typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= MAX_AMOUNT && Number(n.toFixed(minorUnits)) === n;
}
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isDate = (x: unknown) => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x) && new Date(`${x}T00:00:00Z`).toISOString().startsWith(x);
const safeDate = (x: unknown) => { try { return isDate(x); } catch { return false; } };

class Checker {
  issues: Issue[] = [];
  private roles: Set<string>;
  private branches: Set<string>;
  private categories: Set<string>;
  private people: Set<string>;
  constructor(private company: Company) {
    this.roles = new Set(company.roles.map((x) => x.id));
    this.branches = new Set(company.branches.map((x) => x.id));
    this.categories = new Set(company.categories.map((x) => x.id));
    this.people = new Set(company.people.map((x) => x.id));
  }
  add(code: Issue["code"], where: string) { this.issues.push({ code, where }); }
  fields(x: Record<string, unknown>, where: string, required: string[], optional: string[] = []) {
    for (const f of required) if (x[f] === undefined) this.add("missing_field", `${where}.${f}`);
    // A field nobody reads could be a condition the author relies on.
    for (const f of Object.keys(x)) if (!required.includes(f) && !optional.includes(f)) this.add(f === "controls" ? "controls_in_policy" : "unsupported_field", `${where}.${f}`);
  }
  amount(n: unknown, where: string) { if (!isMoney(n, this.company.minorUnits)) this.add("bad_amount", where); }
  role(id: unknown, where: string) { if (!this.roles.has(id as string)) this.add("unknown_role", where); }
  person(id: unknown, where: string) { if (!this.people.has(id as string)) this.add("unknown_person", where); }
  scope(x: Record<string, unknown>, where: string) {
    for (const [field, known, code] of [["branches", this.branches, "unknown_branch"], ["categories", this.categories, "unknown_category"]] as const) {
      const list = x[field];
      if (list === undefined) continue;
      if (!Array.isArray(list)) this.add("bad_value", `${where}.${field}`);
      else if (list.length === 0) this.add("empty_scope", `${where}.${field}`);
      else for (const id of list) if (!known.has(id)) this.add(code, `${where}.${field}`);
    }
  }
  unique(ids: unknown[], where: string) { if (new Set(ids).size !== ids.length) this.add("duplicate_id", where); }
}

export function validatePolicy(policy: Policy, company: Company): Issue[] {
  const c = new Checker(company);
  const p: unknown = policy;
  if (!isRecord(p)) return [{ code: "bad_value", where: "policy" }];
  c.fields(p, "policy", ["version", "enforcement", "rules"], ["delegations"]);
  if (!Number.isInteger(p.version)) c.add("bad_value", "policy.version");
  if (isRecord(p.enforcement)) {
    c.fields(p.enforcement, "enforcement", ["requesterCannotApprove", "distinctApprovers"]);
    for (const [k, v] of Object.entries(p.enforcement)) if (typeof v !== "boolean") c.add("bad_value", `enforcement.${k}`);
  } else c.add("bad_value", "policy.enforcement");
  if (!Array.isArray(p.rules)) c.add("bad_value", "policy.rules");
  else {
    c.unique(p.rules.map((r) => (r as { id?: unknown })?.id), "policy.rules");
    p.rules.forEach((r: unknown, i) => {
      const where = isRecord(r) && typeof r.id === "string" ? r.id : `rules[${i}]`;
      if (!isRecord(r)) return c.add("bad_value", where);
      c.fields(r, where, ["id", "role", "above", "reach"], ["branches", "categories"]);
      c.role(r.role, `${where}.role`);
      c.amount(r.above, `${where}.above`);
      if (r.reach !== "branch" && r.reach !== "company") c.add("bad_value", `${where}.reach`);
      c.scope(r, where);
    });
  }
  if (p.delegations !== undefined && !Array.isArray(p.delegations)) c.add("bad_value", "policy.delegations");
  else (p.delegations as unknown[] | undefined)?.forEach((d, i) => {
    const where = `delegations[${i}]`;
    if (!isRecord(d)) return c.add("bad_value", where);
    c.fields(d, where, ["delegator", "delegate", "role", "from", "to"], ["branches", "categories", "limit", "approvedBy", "revoked"]);
    c.person(d.delegator, `${where}.delegator`);
    c.person(d.delegate, `${where}.delegate`);
    if (d.approvedBy !== undefined) c.person(d.approvedBy, `${where}.approvedBy`);
    c.role(d.role, `${where}.role`);
    if (d.limit !== undefined) c.amount(d.limit, `${where}.limit`);
    if (!safeDate(d.from) || !safeDate(d.to) || (d.from as string) > (d.to as string)) c.add("bad_value", `${where}.dates`);
    c.scope(d, where);
  });
  return c.issues;
}

export function validateCompany(company: Company): Issue[] {
  const c = new Checker(company);
  for (const list of ["roles", "branches", "categories", "people"] as const) {
    if (company[list].length === 0) c.add("missing_field", `company.${list}`);
    c.unique(company[list].map((x) => x.id), `company.${list}`);
  }
  if (!Number.isInteger(company.minorUnits) || company.minorUnits < 0 || company.minorUnits > 3) c.add("bad_value", "company.minorUnits");
  if (!["any_eligible", "reserved"].includes(company.workflow?.assignment)) c.add("bad_value", "company.workflow.assignment");
  if (company.focusRole !== undefined) c.role(company.focusRole, "company.focusRole");
  for (const p of company.people) {
    c.scope({ branches: [p.branch] }, p.id);
    for (const r of p.roles) c.role(r, `${p.id}.roles`);
  }
  (company.authority ?? []).forEach((a, i) => {
    const where = `authority[${i}]`;
    if (!isRecord(a)) return c.add("bad_value", where);
    c.fields(a, where, ["personId", "role", "branches", "source"], ["categories", "limit"]);
    c.person(a.personId, `${where}.personId`);
    c.role(a.role, `${where}.role`);
    c.scope(a, where);
    if (a.limit !== undefined) c.amount(a.limit, `${where}.limit`);
    if (typeof a.source !== "string" || !a.source.trim()) c.add("bad_value", `${where}.source`);
    const holder = company.people.find((p) => p.id === a.personId);
    // Authority extends a role somebody has. It cannot create one, and the own branch comes with the role.
    if (holder && (!holder.roles.includes(a.role as string) || (Array.isArray(a.branches) && a.branches.includes(holder.branch)))) c.add("bad_value", where);
  });
  if (!company.people.some((p) => p.canRequest)) c.add("missing_field", "company.requesters");
  for (const id of [...company.release.authors, ...company.release.approvers]) c.person(id, "company.release");
  return c.issues;
}

export function validateControls(set: ControlSet, company: Company): Issue[] {
  const c = new Checker(company);
  if (set.company !== company.id) c.add("wrong_company", "controls.company");
  if (!Number.isInteger(set.version)) c.add("bad_value", "controls.version");
  c.unique(set.controls.map((x) => x.id), "controls");
  // An empty control file would make every policy look compliant.
  if (!set.controls.some((x) => x.level === "mandatory")) c.add("no_mandatory_controls", "controls");
  for (const { id, level, rule } of set.controls) {
    if (level !== "mandatory" && level !== "advisory") c.add("bad_value", `${id}.level`);
    const r = rule as unknown as Record<string, unknown>;
    switch (rule.kind) {
      case "requester_cannot_approve":
      case "distinct_approvers":
      case "signing_authority":
        c.fields(r, id, ["kind"]);
        break;
      case "minimum_approvals":
        c.fields(r, id, ["kind", "above", "count"], ["branches", "categories"]);
        c.amount(rule.above, `${id}.above`);
        if (!Number.isInteger(rule.count) || rule.count < 1) c.add("bad_value", `${id}.count`);
        c.scope(r, id);
        break;
      case "required_authority":
        c.fields(r, id, ["kind", "above", "anyOf"], ["branches", "categories"]);
        c.amount(rule.above, `${id}.above`);
        if (!rule.anyOf?.length) c.add("empty_scope", `${id}.anyOf`);
        else for (const role of rule.anyOf) c.role(role, `${id}.anyOf`);
        c.scope(r, id);
        break;
      case "delegation_limits":
        c.fields(r, id, ["kind", "maxDays", "allowed"]);
        if (!Number.isInteger(rule.maxDays) || rule.maxDays < 1) c.add("bad_value", `${id}.maxDays`);
        for (const [role, by] of Object.entries(rule.allowed ?? {})) for (const x of [role, ...by]) c.role(x, `${id}.allowed`);
        break;
      case "absence_cover":
        c.fields(r, id, ["kind", "away"]);
        if (!Number.isInteger(rule.away) || rule.away < 1 || rule.away > 3) c.add("bad_value", `${id}.away`);
        break;
      default:
        c.add("unsupported_field", `${id}.kind`);
    }
  }
  return c.issues;
}

/** Why a single request is outside what the engine can judge, or undefined. */
export function requestIssue(r: RequestFacts, company: Company): Issue["code"] | undefined {
  if (!isMoney(r.amount, company.minorUnits) || r.amount === 0) return "bad_amount";
  if (!company.categories.some((c) => c.id === r.category)) return "unknown_category";
  if (!company.people.some((p) => p.id === r.requesterId)) return "unknown_person";
  return undefined;
}
