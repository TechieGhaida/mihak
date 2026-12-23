import { describe, expect, it } from "vitest";
import { absenceTest, applyOps, BASE_POLICY, cellsFor, ORG, replay, route, samePolicy, sample, seed, whileAway } from "../src/engine";

const { history } = seed();
const results = absenceTest(BASE_POLICY, ORG, history);

describe("absence test", () => {
  it("ranks the people the company cannot do without", () => {
    expect(results[0]!.stopped).toBeGreaterThan(100);
    expect(results.map((r) => r.personId)).not.toContain("d-br");
    for (const r of results) expect(r.covered).toBe(false);
  });
  it("suggests only deputies who cover every case that worked before", () => {
    const cells = cellsFor([BASE_POLICY], ORG).map(sample).filter((c) => route(BASE_POLICY, ORG, c).outcome === "ok");
    for (const r of results) {
      expect(r.suitable.length).toBeGreaterThan(0);
      for (const deputy of r.suitable) {
        const org = whileAway(ORG, r.personId, deputy);
        for (const c of cells) {
          const out = route(BASE_POLICY, org, c);
          expect(out.outcome).toBe("ok");
          expect(out.steps.map((s) => s.personId)).not.toContain(r.personId);
        }
      }
    }
  });
  it("matches a replay with the same person away", () => {
    for (const r of results)
      expect(replay(BASE_POLICY, BASE_POLICY, ORG, history, whileAway(ORG, r.personId)).blocked).toBe(r.stopped);
  });
  it("treats named deputies as part of the policy and clears the risk", () => {
    const deputies = Object.fromEntries(results.map((r) => [r.personId, r.suitable[0]!]));
    const p = applyOps(BASE_POLICY, [{ type: "set_deputies", deputies }]);
    expect(samePolicy(p, BASE_POLICY)).toBe(false);
    expect(absenceTest(p, ORG, history).every((r) => r.covered)).toBe(true);
  });
});
