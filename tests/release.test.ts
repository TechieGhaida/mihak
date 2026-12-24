import { describe, expect, it } from "vitest";
import {
  absenceTest, assess, BASE_POLICY, collectEvidence, COMPANY, CONTROLS, evaluate, fingerprint, firstTampered, grantsFor, moveOpen, newGrants, readiness, release, ReleaseRefused, seed, verify,
  type GateId, type MemoRecord, type Release, type ReleaseInput,
} from "../src/engine";
import { control, CTX, edit, FIXED, policy, PROPOSED, rule, TODAY, tiny, person } from "./helpers";

const { history, open } = seed();
const input = (over: Partial<ReleaseInput> = {}): ReleaseInput => ({ company: COMPANY, controls: CONTROLS, on: TODAY, versions: [BASE_POLICY], draft: FIXED, history, open, moves: {}, parent: "", ...over });
const sign = (over = {}) => ({ authorId: "analyst", approverId: "r-ceo", note: "", accepted: ["resilience"] as GateId[], at: "2026-12-23T00:00:00Z", ...over });
const attempt = async (i: ReleaseInput, s = sign(), ledger: Release[] = []) => {
  try { return (await release(ledger, i, await collectEvidence(i), s)).length; } catch (e) { return e instanceof ReleaseRefused ? e.code : String(e); }
};
const line = (i: ReleaseInput, id: GateId) => assess(i).gate.find((g) => g.id === id);
const question = (ruling?: "not_a_rule"): MemoRecord => ({ text: "x", questions: [{ quote: "x", doubt: "no_rule", ...(ruling ? { ruling } : {}) }] });

describe("D6 release gate", () => {
  it("keeps each concern on its own line", () => {
    const gate = assess(input()).gate;
    expect(new Set(gate.map((g) => g.dimension))).toEqual(new Set(["unknown", "feasibility", "compliance", "resilience"]));
    expect(gate.filter((g) => g.state !== "pass").map((g) => [g.id, g.state, g.count])).toEqual([["resilience", "accept", 6]]);
  });
  it("is not ready until the open risk is accepted by name", async () => {
    expect(readiness(input(), assess(input()).gate)).toBe("needs_acceptance");
    expect(await attempt(input(), sign({ accepted: [] }))).toBe("not_accepted");
    expect(await attempt(input())).toBe(1);
  });
  it("needs no acceptance once every approver has a deputy", async () => {
    const rows = absenceTest(FIXED, CTX, history);
    const draft = edit(FIXED, { type: "set_delegations", from: rows.map((r) => r.personId), delegations: rows.flatMap((r) => grantsFor(r.personId, r.suitable[0]!, CTX)) });
    const i = input({ draft });
    expect(readiness(i, assess(i).gate)).toBe("ready");
    // The branch manager would gain authority from this release, so they cannot approve it.
    expect(await attempt(i, sign({ approverId: "r-br", accepted: [] }))).toBe("approver_is_deputy");
    const ledger = await release([], i, await collectEvidence(i), sign({ accepted: [] }));
    const live = ledger[0]!.policy;
    expect(live.delegations!.every((d) => d.approvedBy === "r-ceo")).toBe(true);
    expect(evaluate(live, { ...CTX, away: ["r-mgr"] }, { requesterId: "r-eng", category: "it", amount: 100 }).steps[0]).toMatchObject({ personId: "r-br", for: "r-mgr" });
  });

  it.each([
    ["new requests that can never finish", input({ draft: PROPOSED }), "feasibility"],
    ["a mandatory control violation", input({ draft: edit(FIXED, { type: "remove_rule", ruleId: "R4" }) }), "controls"],
    ["a mandatory violation that is already live", input({ versions: [edit(BASE_POLICY, { type: "remove_rule", ruleId: "R4" })], draft: edit(FIXED, { type: "remove_rule", ruleId: "R4" }) }), "controls"],
    ["an unanswered sentence in the memo", input({ memo: question() }), "memo"],
    ["a rule from an automated reader that nobody confirmed", input({ memo: { text: "x", questions: [], proposed: [{ quote: "x", op: { type: "remove_rule", ruleId: "R1" }, confirmed: false }] } }), "proposed"],
    ["a signer whose authority is not on record", input({ company: { ...COMPANY, authority: undefined } }), "authority"],
    ["policy input it cannot interpret", input({ draft: { ...FIXED, rules: [...FIXED.rules, { id: "R9", role: "ceo", above: 1, reach: "company", when: "urgent" } as never] } }), "inputs"],
    ["an open request with a history it cannot interpret", input({ open: [{ ...open[0]!, signatures: [{ role: "manager", personId: "gone", waitDays: 1 }] }] }), "open_unknown"],
    ["a choice that would strand an open request", input({ versions: [BASE_POLICY], draft: edit(PROPOSED), moves: { [open.find((o) => o.requesterId === "j-eng" && o.amount > 20_000)!.id]: "move" } }), "open_choice"],
    ["a grant the controls do not allow", input({ draft: { ...FIXED, delegations: grantsFor("r-fin", "r-eng", CTX) } }), "delegation"],
  ] as [string, ReleaseInput, GateId][])("refuses %s, even if someone accepts it", async (_, i, id) => {
    expect(line(i, id)?.state).toBe("block");
    expect(await attempt(i, sign({ accepted: assess(i).gate.map((g) => g.id) }))).toBe("blocked");
  });

  it("opens again once the sentence is answered", async () => expect(await attempt(input({ memo: question("not_a_rule") }))).toBe(1));

  it("blocks a new route that can get stuck, and only asks about an old one", () => {
    const people = [person("r", "n", [], true), person("a", "n", ["x", "y"]), person("b", "n", ["x"])];
    const ctx = tiny(people, ["x", "y"]);
    const risky = policy([rule("R1", "x", 0), rule("R2", "y", 0)]);
    const calm = policy([rule("R1", "x", 0)]);
    const on = (versions: typeof risky[], draft: typeof risky) => line(input({ company: ctx.company, controls: ctx.controls, versions, draft, history: [], open: [] }), "order")!.state;
    expect(on([calm], risky)).toBe("block");
    expect(on([risky], { ...risky, version: 2 })).toBe("accept");
  });

  it("treats absence cover as a block when the company makes it mandatory", () => {
    const controls = { ...CONTROLS, controls: CONTROLS.controls.map((c) => (c.id === "RES-001" ? { ...c, level: "mandatory" as const } : c)) };
    expect(line(input({ controls }), "resilience")?.state).toBe("block");
    const two = { ...CONTROLS, controls: [...CONTROLS.controls, control("RES-002", { kind: "absence_cover", away: 2 }, "advisory")] };
    expect(line(input({ controls: two }), "resilience")!.count).toBeGreaterThan(6);
  });

  it("refuses the author, strangers and an unchanged policy", async () => {
    expect(await attempt(input(), sign({ approverId: "analyst" }))).toBe("same_person");
    expect(await attempt(input(), sign({ approverId: "r-eng" }))).toBe("not_an_approver");
    expect(await attempt(input({ draft: BASE_POLICY }))).toBe("no_change");
  });

  it("ignores an approval somebody wrote into the draft", () => {
    const forged = grantsFor("r-fin", "r-br", CTX).map((d) => ({ ...d, approvedBy: "r-ceo" }));
    expect(newGrants(input({ draft: { ...FIXED, delegations: forged } }))).toHaveLength(1);
    expect(newGrants(input({ versions: [{ ...BASE_POLICY, delegations: forged }], draft: { ...FIXED, delegations: forged } }))).toHaveLength(0);
  });
});

describe("evidence", () => {
  const changes: [string, Partial<ReleaseInput>][] = [
    ["the draft", { draft: edit(FIXED, { type: "set_threshold", ruleId: "R2", above: 25_000 }) }],
    ["a control", { controls: { ...CONTROLS, version: CONTROLS.version + 1 } }],
    ["the people", { company: { ...COMPANY, people: COMPANY.people.map((p) => (p.id === "j-br" ? { ...p, roles: [] } : p)) } }],
    ["the date", { on: "2026-12-24" }],
    ["an open request", { open: open.map((o, i) => (i ? o : { ...o, amount: o.amount + 0.01 })) }],
    ["a decision on an open request", { moves: { [open[0]!.id]: "keep" } }],
    ["the memo", { memo: question("not_a_rule") }],
    ["the version in force", { versions: [BASE_POLICY, { ...BASE_POLICY, version: 2 }] }],
    ["the latest release", { parent: "abc" }],
  ];
  it.each(changes)("is stale after a change to %s", async (_, change) => {
    const old = await collectEvidence(input());
    expect(await fingerprint(input(change))).not.toBe(old.fingerprint);
    await expect(release([], input(change), old, sign())).rejects.toMatchObject({ code: "stale" });
  });
  it("does not depend on the order in which fields were written", async () => {
    const shuffled = { ...input(), draft: Object.fromEntries(Object.entries(FIXED).reverse()) as unknown as typeof FIXED };
    expect(await fingerprint(shuffled)).toBe(await fingerprint(input()));
  });
  it("cannot be edited to open the gate", async () => {
    const bad = input({ draft: PROPOSED });
    const evidence = await collectEvidence(bad);
    const doctored = { ...evidence, gate: evidence.gate.map((g) => ({ ...g, state: "pass" as const, count: 0 })) };
    await expect(release([], bad, doctored, sign())).rejects.toMatchObject({ code: "stale" });
  });
  it("records what was accepted, by whom, under which controls", async () => {
    const [r] = await release([], input(), await collectEvidence(input()), sign());
    expect(r).toMatchObject({ accepted: ["resilience"], approverId: "r-ceo", policy: { version: 2 }, evidence: { controls: { version: CONTROLS.version }, domain: { cells: 144 } } });
  });
});

describe("release ledger", () => {
  it("detects an edited entry and refuses to build on it", async () => {
    const one = await release([], input(), await collectEvidence(input()), sign());
    const next = input({ versions: [BASE_POLICY, one[0]!.policy], draft: edit(one[0]!.policy, { type: "set_threshold", ruleId: "R2", above: 30_000 }), parent: one[0]!.hash });
    const two = await release(one, next, await collectEvidence(next), sign());
    expect(await firstTampered(two)).toBe(-1);
    two[0]!.note = "edited";
    expect(await firstTampered(two)).toBe(0);
    await expect(release(two, { ...next, parent: two[1]!.hash }, await collectEvidence({ ...next, parent: two[1]!.hash }), sign())).rejects.toMatchObject({ code: "tampered" });
  });
  it("remembers which version a moved request came from", () => {
    const a = assess(input());
    const after = moveOpen(open, a.transitions, {}, 2);
    expect(after.filter((o) => o.policyVersion === 2)).toHaveLength(5);
    for (const o of after) expect(o.movedFrom).toBe(o.policyVersion === 2 ? 1 : undefined);
    expect(moveOpen(after, a.transitions, {}, 3).every((o) => o.movedFrom === undefined || o.movedFrom === 1)).toBe(true);
  });
});

describe("the demonstration keeps its published figures", () => {
  it("144 cases, three problems", () => expect(verify(BASE_POLICY, PROPOSED, CTX)).toMatchObject({ domain: { cells: 144, requesters: 6, categories: 4, bands: 6, undecided: 0 }, feasibility: "fail", compliance: "pass", findings: { length: 3 } }));
});
