import { describe, expect, it } from "vitest";
import {
  amountsIn, applyOps, BASE_POLICY, cellsFor, checkProposal, COMPANY, evaluate, findSplits, inCell, planTransitions, readMemoLocally,
  repairsFor, replay, sample, seed, sound, verify, type Policy, type RequestFacts, type Rule,
} from "../src/engine";
import { CTX, PROPOSED as proposed } from "./helpers";

// The original suite, kept with the same expectations. Only the names of the calls changed.
const ROLES = COMPANY.roles.map((x) => x.id);
const BRANCHES = COMPANY.branches.map((x) => x.id);
const CATEGORIES = COMPANY.categories.map((x) => x.id);
const ORG = COMPANY.people;
const { history, open } = seed();
let s = 7;
const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)]!;

function randomPolicy(): Policy {
  const rules = Array.from({ length: 1 + Math.floor(rnd() * 5) }, (_, i): Rule => ({
    id: `R${i + 1}`, role: pick(ROLES), above: pick([0, 5_000, 20_000, 50_000, 200_000]), reach: pick(["branch", "company"] as const),
    ...(rnd() < 0.3 ? { branches: [pick(BRANCHES)] } : {}), ...(rnd() < 0.3 ? { categories: [pick(CATEGORIES)] } : {}),
  }));
  return { version: 1, enforcement: { requesterCannotApprove: rnd() < 0.7, distinctApprovers: rnd() < 0.7 }, rules };
}
const randomRequest = (): RequestFacts => ({
  amount: Math.ceil(rnd() * (rnd() < 0.5 ? 30_000 : 400_000)), category: pick(CATEGORIES), requesterId: pick(ORG.filter((p) => p.canRequest)).id,
});

describe("exhaustive check", () => {
  it("answers for any request exactly as its cell's sample does", () => {
    for (let i = 0; i < 300; i++) {
      const p = randomPolicy();
      const cells = cellsFor([p], CTX);
      for (let j = 0; j < 60; j++) {
        const r = randomRequest();
        const home = cells.filter((c) => inCell(c, r));
        expect(home).toHaveLength(1);
        expect(evaluate(p, CTX, r)).toEqual(evaluate(p, CTX, sample(home[0]!)));
      }
    }
  });

  it("never calls a route safe when it breaks separation of duties", () => {
    for (let i = 0; i < 5000; i++) {
      const p = randomPolicy();
      const r = randomRequest();
      const out = evaluate(p, CTX, r);
      if (!sound(out)) continue;
      const people = out.steps.map((x) => x.personId);
      expect(people.length).toBeGreaterThan(0);
      expect(people).not.toContain(r.requesterId);
      expect(new Set(people).size).toBe(people.length);
      for (const x of out.steps) expect(ORG.find((q) => q.id === x.personId)!.roles).toContain(x.role);
    }
  });

  it("a larger amount never needs fewer signatures", () => {
    for (let i = 0; i < 3000; i++) {
      const p = randomPolicy();
      const r = randomRequest();
      const roles = (x: RequestFacts) => evaluate(p, CTX, x).steps.map((q) => q.role);
      expect(roles({ ...r, amount: r.amount + 100_000 })).toEqual(expect.arrayContaining(roles(r)));
    }
  });
});

describe("the memo scenario", () => {
  const { findings } = verify(BASE_POLICY, proposed, CTX);
  it("starts from a clean policy", () => expect(verify(BASE_POLICY, BASE_POLICY, CTX).findings).toEqual([]));
  it("finds one distinct failure in each branch", () => {
    expect(findings.map((f) => [f.branch, f.kind, f.dimension, f.isNew]).sort()).toEqual([
      ["dammam", "same_person", "feasibility", true], ["jeddah", "no_approver", "feasibility", true], ["riyadh", "self_only", "feasibility", true],
    ]);
  });
  it("offers only repairs that hold up", () => {
    for (const f of findings) {
      const repairs = repairsFor(f, BASE_POLICY, proposed, CTX, findings);
      expect(repairs.length).toBeGreaterThan(0);
      for (const r of repairs) {
        const after = verify(BASE_POLICY, applyOps(proposed, r.ops), CTX).findings;
        expect(after.map((x) => x.key)).not.toContain(f.key);
        expect(after.length).toBeLessThan(findings.length);
      }
    }
  });
  it("replays the year and plans open requests", () => {
    const impact = replay(BASE_POLICY, proposed, CTX, history);
    expect(impact.changed).toBeGreaterThan(20);
    expect(impact.blocked).toBeGreaterThan(0);
    expect(replay(BASE_POLICY, BASE_POLICY, CTX, history)).toMatchObject({ changed: 0, blocked: 0, addedDays: 0 });
    const plan = planTransitions([BASE_POLICY], proposed, CTX, open);
    for (const t of plan) {
      if (!t.moved!.possible) expect(t.advice).toBe("keep");
      if (t.request.signatures.length) expect(t.advice).toBe("keep");
    }
    expect(plan.some((t) => t.advice === "move" && t.class === "move")).toBe(true);
  });
  it("finds the planted split orders", () => {
    const groups = findSplits(BASE_POLICY, proposed, "finance", history);
    for (const t of ["T1", "T2", "T3", "T4"]) expect(groups.some((g) => g.requests[0]!.supplier === t)).toBe(true);
  });
});

describe("policies that break a control", () => {
  it("catches a gap below the lowest threshold and closes it", () => {
    const p = applyOps(BASE_POLICY, [{ type: "set_threshold", ruleId: "R1", above: 5000 }]);
    const { findings } = verify(BASE_POLICY, p, CTX);
    expect(new Set(findings.map((f) => f.kind))).toEqual(new Set(["too_few_approvals"]));
    expect(repairsFor(findings[0]!, BASE_POLICY, p, CTX, findings)[0]?.id).toBe("guard_everything");
  });
  it("reports a disabled safeguard as a control violation, not as fine", () => {
    const p = applyOps(proposed, [{ type: "set_enforcement", setting: "requesterCannotApprove", value: false }]);
    expect(verify(BASE_POLICY, p, CTX).findings.find((f) => f.branch === "riyadh")).toMatchObject({ dimension: "compliance", controlId: "SOD-001" });
  });
});

describe("memo reader", () => {
  const memo = "يُشترط اعتماد المدير المالي للفرع على كل طلب شراء تتجاوز قيمته ٢٠ ألف ريال. كما يلزم اعتماد مدير المشتريات على عقود الخدمات فوق 75,000 ريال. ويُراعى تسريع الطلبات العاجلة قدر الإمكان.";
  it("reads amounts in both digit systems", () => expect(amountsIn("٢٠ ألف و 75,000 و 1.5 مليون و 30k و ٢٠٬٠٠٠")).toEqual([20000, 75000, 1500000, 30000, 20000]));
  it("turns the memo into the proposed policy and leaves the vague line alone", () => {
    const p = checkProposal(memo, BASE_POLICY, readMemoLocally(memo, BASE_POLICY, COMPANY), COMPANY);
    expect(p.rejected).toEqual([]);
    expect(p.unresolved).toHaveLength(1);
    expect(applyOps(BASE_POLICY, p.ops.map((o) => o.op)).rules).toEqual(proposed.rules);
  });
  it("drops invented quotes, amounts and rules", () => {
    const quote = "اعتماد مدير المشتريات على عقود الخدمات فوق 75,000 ريال";
    const p = checkProposal(memo, BASE_POLICY, { unresolved: [], ops: [
      { op: { type: "set_threshold", ruleId: "R2", above: 10_000 }, quote: "المدير المالي فوق 10,000" },
      { op: { type: "set_threshold", ruleId: "R3", above: 70_000 }, quote },
      { op: { type: "set_threshold", ruleId: "R9", above: 75_000 }, quote },
    ] }, COMPANY);
    expect(p.ops).toEqual([]);
    expect(p.rejected.map((r) => r.reason)).toEqual(["quote_not_in_memo", "number_not_in_quote", "unknown_rule"]);
  });
});
