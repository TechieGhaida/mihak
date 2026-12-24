import { describe, expect, it } from "vitest";
import { absenceTest, applyOps, BASE_POLICY, cellsFor, evaluate, grantsFor, replay, samePolicy, sample, seed, sound } from "../src/engine";
import { CTX } from "./helpers";

const { history } = seed();
const results = absenceTest(BASE_POLICY, CTX, history);

describe("absence test", () => {
  it("ranks the people the company cannot do without", () => {
    expect(results.map((r) => [r.personId, r.stopped])).toEqual([["r-mgr", 159], ["j-mgr", 131], ["d-mgr", 66], ["r-fin", 14], ["r-ceo", 11], ["r-proc", 5]]);
    for (const r of results) expect(r.covered).toBe(false);
  });
  it("suggests only deputies who cover every case that worked before", () => {
    const cells = cellsFor([BASE_POLICY], CTX).map(sample).filter((c) => sound(evaluate(BASE_POLICY, CTX, c)));
    for (const r of results) {
      expect(r.suitable.length).toBeGreaterThan(0);
      for (const deputy of r.suitable) {
        const p = applyOps(BASE_POLICY, [{ type: "set_delegations", from: [r.personId], delegations: grantsFor(r.personId, deputy, CTX) }]);
        for (const c of cells) {
          const out = evaluate(p, { ...CTX, away: [r.personId], proposedGrants: true }, c);
          expect(sound(out)).toBe(true);
          expect(out.steps.map((s) => s.personId)).not.toContain(r.personId);
        }
      }
    }
  });
  it("matches a replay with the same person away", () => {
    for (const r of results) expect(replay(BASE_POLICY, BASE_POLICY, CTX, history, { ...CTX, away: [r.personId] }).blocked).toBe(r.stopped);
  });
  it("treats named deputies as part of the policy and clears the risk", () => {
    const p = applyOps(BASE_POLICY, [{ type: "set_delegations", from: results.map((r) => r.personId), delegations: results.flatMap((r) => grantsFor(r.personId, r.suitable[0]!, CTX)) }]);
    expect(samePolicy(p, BASE_POLICY)).toBe(false);
    const after = absenceTest(p, CTX, history);
    expect(after.every((r) => r.covered && r.proposed)).toBe(true);
    // A proposed grant is not authority yet.
    expect(sound(evaluate(p, { ...CTX, away: ["r-mgr"] }, { requesterId: "r-eng", category: "it", amount: 100 }))).toBe(false);
  });
});
