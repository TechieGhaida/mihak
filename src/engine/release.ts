import { controlsOf, type ControlSet } from "./controls";
import type { Context } from "./evaluate";
import type { OpenQuestion } from "./memo";
import type { Op } from "./ops";
import { canonical, samePolicy } from "./ops";
import { absenceTest, jointAbsences, type Absence, type JointAbsence } from "./resilience";
import { planTransitions, type Move, type Transition } from "./transitions";
import type { Company, OpenRequest, Policy, PurchaseRequest } from "./types";
import { verify, type Verification } from "./verify";

/** Changes whenever the engine could answer differently. Evidence from another version is stale. */
export const ENGINE_VERSION = "1.1.0";

/** How a person settled an open question from the memo. */
export type Ruling = "not_a_rule" | "handled_in_policy";
export interface MemoRecord {
  text: string;
  questions: (OpenQuestion & { ruling?: Ruling })[];
  /** Rules an automated reader proposed. They passed the checks, and each still needs a person to confirm it. */
  proposed?: { quote: string; op: Op; confirmed: boolean }[];
}

/** Everything a release decision depends on. If any of it changes, earlier evidence no longer applies. */
export interface ReleaseInput {
  company: Company;
  controls: ControlSet;
  on: string;
  /** Every released version, oldest first. The last one is in force. */
  versions: Policy[];
  draft: Policy;
  history: PurchaseRequest[];
  open: OpenRequest[];
  moves: Record<string, Move>;
  memo?: MemoRecord;
  /** Hash of the latest release, or empty. Catches a release made meanwhile. */
  parent: string;
}

/** pass: nothing found. accept: a named person has to accept it. block: release is refused. */
export type GateState = "pass" | "accept" | "block";
export type GateId = "inputs" | "authority" | "feasibility" | "order" | "controls" | "advisory" | "delegation" | "memo" | "proposed" | "open_unknown" | "open_blocked" | "open_choice" | "resilience";
export interface GateItem {
  id: GateId;
  dimension: "unknown" | "feasibility" | "compliance" | "resilience";
  state: GateState;
  count: number;
  /** Control ids behind the item. */
  controls?: string[];
}

export interface Assessment {
  verification: Verification;
  absences: Absence[];
  joint: { tested: number; complete: boolean; stops: JointAbsence[] };
  transitions: Transition[];
  gate: GateItem[];
}

export type Readiness = "no_change" | "blocked" | "needs_acceptance" | "ready";

const context = (i: ReleaseInput): Context => ({ company: i.company, controls: i.controls, on: i.on });
export const decisionFor = (t: Transition, moves: Record<string, Move>): Move => moves[t.request.id] ?? t.advice;

export function assess(input: ReleaseInput): Assessment {
  const ctx = context(input);
  const base = input.versions.at(-1)!;
  const verification = verify(base, input.draft, ctx);
  const broken = verification.issues.length > 0;
  const absences = broken ? [] : absenceTest(input.draft, ctx, input.history);
  const joint = broken ? { tested: 0, complete: false, stops: [] } : jointAbsences(input.draft, ctx, input.history);
  const transitions = broken ? [] : planTransitions(input.versions, input.draft, ctx, input.open);
  return { verification, absences, joint, transitions, gate: gateFor(input, { verification, absences, joint, transitions }) };
}

/** Each concern gets its own line. No line can be cancelled out by another. */
export function gateFor(input: ReleaseInput, a: Omit<Assessment, "gate">): GateItem[] {
  const { verification: v, transitions } = a;
  const items: GateItem[] = [];
  const add = (id: GateId, dimension: GateItem["dimension"], count: number, bad: GateState, controls?: string[]) =>
    items.push({ id, dimension, count, state: count ? bad : "pass", ...(controls?.length ? { controls: [...new Set(controls)] } : {}) });

  add("inputs", "unknown", v.issues.length + v.domain.undecided, "block");
  const unverified = v.findings.filter((f) => f.dimension === "unknown" && f.level === "mandatory");
  add("authority", "unknown", unverified.length, "block", unverified.map((f) => f.controlId!));
  add("memo", "unknown", input.memo?.questions.filter((q) => !q.ruling).length ?? 0, "block");
  add("proposed", "unknown", input.memo?.proposed?.filter((p) => !p.confirmed).length ?? 0, "block");
  add("open_unknown", "unknown", transitions.filter((t) => t.class === "unknown").length, "block");

  const stuck = v.findings.filter((f) => f.dimension === "feasibility" && f.kind !== "dead_end");
  const order = v.findings.filter((f) => f.kind === "dead_end");
  // A problem that is already live is not caused by this change, but someone has to know it stays.
  for (const [id, all] of [["feasibility", stuck], ["order", order]] as const) {
    const fresh = all.filter((f) => f.isNew).length;
    add(id, "feasibility", fresh || all.length, fresh ? "block" : "accept");
  }
  add("open_choice", "feasibility", transitions.filter((t) => t.allowed.length && !t.allowed.includes(decisionFor(t, input.moves))).length, "block");
  add("open_blocked", "feasibility", transitions.filter((t) => t.class === "blocked").length, "accept");

  // A mandatory control blocks whether or not the violation is new.
  const violations = v.findings.filter((f) => f.dimension === "compliance");
  const hard = violations.filter((f) => f.level === "mandatory");
  const soft = violations.filter((f) => f.level === "advisory");
  add("controls", "compliance", hard.length, "block", hard.map((f) => f.controlId!));
  add("delegation", "compliance", v.faultyGrants.length, "block");
  add("advisory", "compliance", soft.length, "accept", soft.map((f) => f.controlId!));

  const cover = controlsOf(input.controls, "absence_cover");
  const ctx = context(input);
  const uncovered = (away: number) =>
    a.absences.filter((x) => !x.covered).length + (away > 1 ? a.joint.stops.length + Number(!a.joint.complete) : 0) +
    (away > 2 ? jointAbsences(input.draft, ctx, input.history, 3).stops.length : 0);
  for (const level of ["mandatory", "advisory"] as const) {
    const mine = cover.filter((c) => c.level === level);
    if (mine.length) add("resilience", "resilience", v.issues.length ? 1 : Math.max(...mine.map((c) => uncovered(c.rule.away))), level === "mandatory" ? "block" : "accept", mine.map((c) => c.id));
  }
  return items;
}

export function readiness(input: ReleaseInput, gate: GateItem[], accepted: GateId[] = []): Readiness {
  if (samePolicy(input.versions.at(-1)!, input.draft)) return "no_change";
  if (gate.some((g) => g.state === "block")) return "blocked";
  return gate.some((g) => g.state === "accept" && !accepted.includes(g.id)) ? "needs_acceptance" : "ready";
}

async function sha256(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Identifies one exact set of inputs and the engine that read them. */
export const fingerprint = (input: ReleaseInput) => sha256(canonical([ENGINE_VERSION, input]));

/** What was found, tied to what it was found about. */
export interface Evidence {
  fingerprint: string;
  engine: string;
  on: string;
  company: { id: string; version: number };
  controls: { version: number; hash: string };
  domain: Verification["domain"];
  gate: GateItem[];
}

export async function collectEvidence(input: ReleaseInput, assessment = assess(input)): Promise<Evidence> {
  return {
    fingerprint: await fingerprint(input),
    engine: ENGINE_VERSION,
    on: input.on,
    company: { id: input.company.id, version: input.company.version },
    controls: { version: input.controls.version, hash: await sha256(canonical(input.controls)) },
    domain: assessment.verification.domain,
    gate: assessment.gate,
  };
}

export interface Release {
  policy: Policy;
  note: string;
  authorId: string;
  approverId: string;
  at: string;
  /** Gate lines the approver accepted by name. */
  accepted: GateId[];
  evidence: Evidence;
  parent: string;
  hash: string;
}

export type RefusalCode = "same_person" | "not_an_approver" | "approver_is_deputy" | "stale" | "tampered" | "blocked" | "not_accepted" | "no_change";
export class ReleaseRefused extends Error {
  constructor(readonly code: RefusalCode) { super(`Release refused: ${code}`); }
}

const digest = ({ hash: _, ...body }: Release | (Omit<Release, "hash"> & { hash?: string })) => sha256(canonical(body));

/** Grants this release would bring into force. An approval written into the draft by hand counts for nothing. */
export function newGrants(input: ReleaseInput) {
  const inForce = new Set((input.versions.at(-1)!.delegations ?? []).map(canonical));
  return (input.draft.delegations ?? []).filter((d) => !d.revoked && !(d.approvedBy && inForce.has(canonical(d))));
}

/** Who may approve this draft: a listed approver who did not write it and gains no authority from it. */
export function approverFault(input: ReleaseInput, authorId: string, approverId: string): RefusalCode | undefined {
  if (authorId === approverId) return "same_person";
  if (!input.company.release.approvers.includes(approverId)) return "not_an_approver";
  if (newGrants(input).some((g) => g.delegate === approverId)) return "approver_is_deputy";
  return undefined;
}

/**
 * The only way to add a version. The caller's evidence must describe exactly
 * these inputs, and the checks run again here, so neither an old result nor a
 * hand-made one can open the gate.
 */
export async function release(
  ledger: Release[], input: ReleaseInput, evidence: Evidence,
  sign: { authorId: string; approverId: string; note: string; accepted: GateId[]; at: string },
): Promise<Release[]> {
  const fault = approverFault(input, sign.authorId, sign.approverId);
  if (fault) throw new ReleaseRefused(fault);
  if ((await firstTampered(ledger)) >= 0) throw new ReleaseRefused("tampered");
  if (input.parent !== (ledger.at(-1)?.hash ?? "") || evidence.fingerprint !== (await fingerprint(input))) throw new ReleaseRefused("stale");
  const fresh = await collectEvidence(input);
  if (canonical(fresh) !== canonical(evidence)) throw new ReleaseRefused("stale");
  const state = readiness(input, fresh.gate, sign.accepted);
  if (state === "blocked" || state === "no_change") throw new ReleaseRefused(state);
  if (state === "needs_acceptance") throw new ReleaseRefused("not_accepted");
  const fresher = new Set(newGrants(input));
  const policy: Policy = {
    ...input.draft,
    version: input.versions.at(-1)!.version + 1,
    ...(input.draft.delegations ? { delegations: input.draft.delegations.map((d) => (fresher.has(d) ? { ...d, approvedBy: sign.approverId } : d)) } : {}),
  };
  const accepted = sign.accepted.filter((id) => fresh.gate.some((g) => g.id === id && g.state === "accept"));
  const body = { policy, note: sign.note, authorId: sign.authorId, approverId: sign.approverId, at: sign.at, accepted, evidence: fresh, parent: input.parent };
  return [...ledger, { ...body, hash: await digest(body) }];
}

/** Open requests after a release. The ones moved remember where they came from. */
export const moveOpen = (open: OpenRequest[], transitions: Transition[], moves: Record<string, Move>, to: number): OpenRequest[] => {
  const moving = new Set(transitions.filter((t) => t.class !== "unaffected" && t.allowed.includes("move") && decisionFor(t, moves) === "move").map((t) => t.request.id));
  return open.map((o) => (moving.has(o.id) ? { ...o, policyVersion: to, movedFrom: o.movedFrom ?? o.policyVersion } : o));
};

/** Index of the first altered entry, or -1 if the chain is intact. It cannot detect a chain rebuilt from the start. */
export async function firstTampered(ledger: Release[]): Promise<number> {
  for (const [i, r] of ledger.entries())
    if (r.parent !== (ledger[i - 1]?.hash ?? "") || (await digest(r)) !== r.hash) return i;
  return -1;
}
