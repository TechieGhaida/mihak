import { authorityFor } from "./authority";
import { controlsOf } from "./controls";
import { grantCovers, grantFault } from "./delegation";
import { explore, requiredSteps, unverifiedOf, violationsOf, type Context, type Feasibility, type Violation } from "./evaluate";
import type { OpenRequest, Policy, Role, Signature } from "./types";
import { requestIssue } from "./validate";

export type Move = "keep" | "move";
/**
 * unaffected: the same people can finish it the same way under both versions.
 * reapprove: it can move, but a signature already given does not count there.
 * blocked: it cannot finish under either version. unknown: its history cannot be interpreted.
 */
export type TransitionClass = "unaffected" | "keep" | "move" | "reapprove" | "blocked" | "unknown";
export type HistoryFault = "unknown_version" | "invalid_request" | "unknown_signer" | "signer_not_authorized" | "duplicate_step" | "step_not_in_policy" | "steps_out_of_order" | "history_breaks_control";

/** What finishing the request under one version would take. */
export interface Side {
  remaining: Role[];
  /** Steps signed by someone this version does not accept. */
  redo: Role[];
  feasibility: Feasibility;
  violations: Violation[];
  possible: boolean;
}

export interface Transition {
  request: OpenRequest;
  class: TransitionClass;
  kept?: Side;
  moved?: Side;
  allowed: Move[];
  advice: Move;
  fault?: HistoryFault;
}

const branchOf = (ctx: Context, id: string) => ctx.company.people.find((p) => p.id === id)?.branch;

/** Could this signature have been given by this person, under the grants of the version it was given in? */
function signatureFault(s: Signature, request: OpenRequest, own: Policy, ctx: Context): HistoryFault | undefined {
  const signer = ctx.company.people.find((p) => p.id === s.personId);
  if (!signer) return "unknown_signer";
  if (!s.for) return signer.roles.includes(s.role) ? undefined : "signer_not_authorized";
  const grant = (own.delegations ?? []).find((g) =>
    g.delegator === s.for && g.delegate === s.personId && g.role === s.role &&
    grantCovers(g, request, branchOf(ctx, request.requesterId)!) && !grantFault(g, ctx.company, ctx.controls, ctx.on));
  return grant ? undefined : "signer_not_authorized";
}

function historyFault(request: OpenRequest, own: Policy, ctx: Context): HistoryFault | undefined {
  const { signatures } = request;
  for (const s of signatures) {
    const fault = signatureFault(s, request, own, ctx);
    if (fault) return fault;
  }
  if (new Set(signatures.map((s) => s.role)).size !== signatures.length) return "duplicate_step";
  const strict = (kind: "requester_cannot_approve" | "distinct_approvers") => controlsOf(ctx.controls, kind).some((c) => c.level === "mandatory");
  const home = branchOf(ctx, request.requesterId)!;
  const abroad = signatures.filter((s) => branchOf(ctx, s.for ?? s.personId) !== home);
  if (controlsOf(ctx.controls, "signing_authority").some((c) => c.level === "mandatory") && abroad.some((s) => authorityFor(ctx.company, s.for ?? s.personId, s.role, request, home) !== "authorized"))
    return "signer_not_authorized";
  const parties = signatures.map((s) => (s.for ? [s.personId, s.for] : [s.personId]));
  if (strict("requester_cannot_approve") && parties.flat().includes(request.requesterId)) return "history_breaks_control";
  if (strict("distinct_approvers") && new Set(parties.flat()).size !== parties.flat().length) return "history_breaks_control";
  // After a move, the first signatures followed the route of another version.
  if (request.movedFrom !== undefined) return undefined;
  const asked = requiredSteps(own, ctx, request).map((s) => s.role);
  if (signatures.some((s) => !asked.includes(s.role))) return "step_not_in_policy";
  // Signing follows the company's order, so what is signed must be the beginning of the route.
  if (signatures.some((s, i) => asked[i] !== s.role)) return "steps_out_of_order";
  return undefined;
}

/** Signatures already given are fixed. Only what is left is searched, and only among people still free to sign. */
function finish(policy: Policy, request: OpenRequest, ctx: Context): Side & { pools: string } {
  const home = branchOf(ctx, request.requesterId);
  const steps = requiredSteps(policy, ctx, request);
  const accepted = (role: Role) => {
    const s = request.signatures.find((x) => x.role === role);
    const step = steps.find((x) => x.role === role)!;
    return !!s && (step.reach === "company" || branchOf(ctx, s.for ?? s.personId) === home);
  };
  const left = steps.filter((s) => !accepted(s.role));
  const before = request.signatures.flatMap((s) => (s.for ? [s.personId, s.for] : [s.personId])).sort();
  const found = explore(left, request.requesterId, policy, ctx, before);
  const violations = violationsOf(steps.map((s) => s.role), found, ctx, request);
  return {
    remaining: left.map((s) => s.role),
    redo: left.map((s) => s.role).filter((role) => request.signatures.some((x) => x.role === role)),
    feasibility: found.feasibility,
    violations,
    possible: found.feasibility.status === "completes" && ![...violations, ...unverifiedOf(found, ctx)].some((v) => v.level === "mandatory"),
    pools: JSON.stringify(left.map((s) => s.pool)),
  };
}

/**
 * What should happen to requests that are already in flight?
 * A request keeps the version it started under unless moving is safe and
 * nobody has signed yet, so no manager is asked to redo finished work.
 */
export function planTransitions(versions: Policy[], draft: Policy, ctx: Context, open: OpenRequest[]): Transition[] {
  return open.map((request): Transition => {
    const unknown = (fault: HistoryFault): Transition => ({ request, class: "unknown", allowed: [], advice: "keep", fault });
    if (requestIssue(request, ctx.company)) return unknown("invalid_request");
    const own = versions.find((v) => v.version === request.policyVersion);
    if (!own) return unknown("unknown_version");
    const fault = historyFault(request, own, ctx);
    if (fault) return unknown(fault);

    const { pools: keptPools, ...kept } = finish(own, request, ctx);
    const { pools: movedPools, ...moved } = finish(draft, request, ctx);
    const allowed: Move[] = [...(kept.possible ? ["keep" as const] : []), ...(moved.possible ? ["move" as const] : [])];
    const rest = { request, kept, moved, allowed };
    if (allowed.length === 0) return { ...rest, class: "blocked", advice: "keep" };
    if (allowed.length === 2 && moved.redo.length === 0 && kept.remaining.join() === moved.remaining.join() && keptPools === movedPools)
      return { ...rest, class: "unaffected", advice: "keep" };
    const advice: Move = moved.possible && (!kept.possible || request.signatures.length === 0) ? "move" : "keep";
    return { ...rest, advice, class: moved.possible && moved.redo.length > 0 ? "reapprove" : advice };
  });
}
