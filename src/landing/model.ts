import { applyOps, BASE_POLICY, breaksMandatory, cellsFor, COMPANY, contextOn, CONTROLS, evaluate, isStuck, repairsFor, replay, sample, seed, unverifiedMandatory, verify, type Cell, type Evaluation, type Op, type Policy, type RequestFacts } from "../engine";

/** Everything the landing page shows is computed here by the same engine the tool uses. No result is written by hand. */
const HISTORY = seed().history;
// The policies here hold no delegation grants, so the results do not depend on the date.
const CTX = contextOn("2026-01-01");
const RULE = BASE_POLICY.rules.find((r) => r.role === COMPANY.focusRole)!;

export const TOTAL = HISTORY.length;
export const LIMITS = [5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 100, 150, 200].map((n) => n * 1000);
export const STARTING_LIMIT = 20_000;
export const LIVE_LIMIT = RULE.above;

export type Tone = "same" | "moved" | "stuck" | "breaks";
export interface Case { cell: Cell; facts: RequestFacts; result: Evaluation; tone: Tone }
/** One past request on the map: where it starts, the branch of each signer in turn, and how it ends. */
export interface Journey { home: number; stops: number[]; stuck: boolean; breaks: boolean }
/** Degrees from the middle of the country, scaled to true distance. */
export const PLACES: Record<string, { x: number; y: number }> = { riyadh: { x: 1.57, y: 0.69 }, jeddah: { x: -5.31, y: -2.51 }, dammam: { x: 4.66, y: 2.42 } };
export const cities = COMPANY.branches.map((b) => b.id);
const cityOf = new Map(COMPANY.people.map((p) => [p.id, cities.indexOf(p.branch)]));

export interface Outcome {
  journeys: Journey[];
  draft: Policy;
  cases: Case[];
  /** Amount ranges, highest first. */
  bands: [number, number][];
  stuck: number;
  breaking: number;
  controls: string[];
}

function judge(draft: Policy): Outcome {
  const cases = cellsFor([BASE_POLICY, draft], CTX).map((cell): Case => {
    const facts = sample(cell);
    const before = evaluate(BASE_POLICY, CTX, facts);
    const result = evaluate(draft, CTX, facts);
    const route = (e: Evaluation) => e.steps.map((s) => s.role).join();
    const tone = isStuck(result) ? "stuck" : breaksMandatory(result) || unverifiedMandatory(result) ? "breaks" : route(before) === route(result) ? "same" : "moved";
    return { cell, facts, result, tone };
  });
  const bands = [...new Map(cases.map((c) => [c.cell.lo, [c.cell.lo, c.cell.hi] as [number, number]])).values()].sort((a, b) => b[0] - a[0]);
  const impact = replay(BASE_POLICY, draft, CTX, HISTORY);
  const controls = [...new Set(verify(BASE_POLICY, draft, CTX).findings.flatMap((f) => (f.dimension !== "feasibility" && f.level === "mandatory" ? [f.controlId!] : [])))];
  const journeys = impact.rows.map((r): Journey => ({
    home: cityOf.get(r.request.requesterId)!,
    stops: r.after.steps.flatMap((s) => (s.personId ? [cityOf.get(s.personId)!] : [])),
    stuck: isStuck(r.after),
    breaks: breaksMandatory(r.after),
  }));
  return { journeys, draft, cases, bands, stuck: impact.blocked, breaking: impact.violating, controls };
}

const seen = new Map<string, Outcome>();
export function outcomeOf(ops: Op[]): Outcome {
  const key = JSON.stringify(ops);
  if (!seen.has(key)) seen.set(key, judge(applyOps(BASE_POLICY, ops)));
  return seen.get(key)!;
}
/** The sentence in the headline, as edits to the policy in force. */
export const sentence = (above: number, reach: "branch" | "company"): Op[] => [{ type: "set_threshold", ruleId: RULE.id, above }, { type: "set_reach", ruleId: RULE.id, reach }];

export const requesters = COMPANY.people.filter((p) => p.canRequest);
export const broken = outcomeOf(sentence(STARTING_LIMIT, "branch"));

/** One request that stops in each branch, and why. */
const found = verify(BASE_POLICY, broken.draft, CTX).findings;
export const reasons = found.map((f) => ({
  branch: f.branch,
  kind: f.kind,
  role: f.role!,
  steps: evaluate(broken.draft, CTX, f.example).steps.map((s) => s.role),
  stuck: HISTORY.filter((r) => COMPANY.people.find((p) => p.id === r.requesterId)!.branch === f.branch && isStuck(evaluate(broken.draft, CTX, r))).length,
}));

/** The repair that clears all of them, with the recorded authority it relies on for the role in question. */
const repair = found.flatMap((f) => repairsFor(f, BASE_POLICY, broken.draft, CTX, found)).find((r) => r.needs.length === 0 && r.alsoFixes === found.length - 1);
export const repaired = outcomeOf([...sentence(STARTING_LIMIT, "branch"), ...(repair?.ops ?? [])]);
export const relies = (repair?.relies ?? []).filter((r) => r.role === COMPANY.focusRole);

/** Three edits that look harmless. Each request can still finish, and each breaks a control. */
export const TEMPTING: { id: "ceo" | "raise" | "self"; ops: Op[] }[] = [
  { id: "ceo", ops: BASE_POLICY.rules.filter((r) => r.role === "ceo").map((r) => ({ type: "remove_rule", ruleId: r.id })) },
  { id: "raise", ops: [{ type: "set_threshold", ruleId: RULE.id, above: 200_000 }] },
  { id: "self", ops: [{ type: "set_enforcement", setting: "requesterCannotApprove", value: false }] },
];
/** Controls the engine judges for each request. The one about absence is judged elsewhere and is advisory. */
export const mandatory = CONTROLS.controls.filter((c) => c.level === "mandatory");
