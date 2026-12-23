import proposedJson from "../../policies/proposed.json";
import { applyOps, BASE_POLICY, ORG, repairsFor, replay, seed, verify, type Policy } from "../engine";

/** The worked example told on the landing page. Every figure comes from the engine, none is written by hand. */
export const PROPOSED = proposedJson as Policy;
const HISTORY = seed().history;

const { findings } = verify(BASE_POLICY, PROPOSED, ORG);
const fix = findings
  .flatMap((f) => repairsFor(f, BASE_POLICY, PROPOSED, ORG, findings))
  .find((r) => r.alsoFixes === findings.length - 1);
export const FIXED = fix ? applyOps(PROPOSED, fix.ops) : PROPOSED;

const broken = replay(BASE_POLICY, PROPOSED, ORG, HISTORY);
const fixed = replay(BASE_POLICY, FIXED, ORG, HISTORY);
const limit = (p: Policy) => p.rules.find((r) => r.role === "finance")?.above ?? 0;
const branchOf = new Map(ORG.map((p) => [p.id, p.branch]));

const BRANCHES = findings.map((f) => f.branch);

export interface Strand { amount: number; branch: number; blocked: boolean; rerouted: boolean; reroutedFixed: boolean }

export const story = {
  total: HISTORY.length,
  blocked: broken.blocked,
  blockedFixed: fixed.blocked,
  limitBefore: limit(BASE_POLICY),
  limitAfter: limit(PROPOSED),
  branches: findings.map((f) => ({
    id: f.branch,
    kind: f.kind,
    blocked: broken.rows.filter((r) => r.after.outcome === "stuck" && branchOf.get(r.request.requesterId) === f.branch).length,
  })),
  strands: broken.rows.map((r, i): Strand => ({
    amount: r.request.amount,
    branch: Math.max(0, BRANCHES.indexOf(branchOf.get(r.request.requesterId)!)),
    blocked: r.after.outcome === "stuck",
    rerouted: r.changed && r.after.outcome === "ok",
    reroutedFixed: fixed.rows[i]!.changed,
  })),
};
export type Story = typeof story;
