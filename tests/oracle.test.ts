import { describe, expect, it } from "vitest";
import { cellsFor, evaluate, explore, inCell, isVerified, repairsFor, sample, verify, applyOps, type Control, type Policy } from "../src/engine";
import { control, person, policy, random, rule, SOD, tiny, TODAY } from "./helpers";
import { truth } from "./oracle";

const ROLES = ["x", "y", "z"];
const AMOUNTS = [0, 10, 20, 30];

/** Small random companies, policies, controls, grants and absences. */
function world(seed: number) {
  const { int, pick, some, chance } = random(seed);
  const branches = ["north", "south"];
  const people = Array.from({ length: 3 + int(3) }, (_, i) => person(`p${i}`, pick(branches), some(ROLES, 0.45), i === 0 || chance(0.4)));
  const scope = () => ({ ...(chance(0.2) ? { branches: [people[0]!.branch] } : {}), ...(chance(0.2) ? { categories: [pick(["a", "b"])] } : {}) });
  const controls: Control[] = [...SOD, control("MIN", { kind: "minimum_approvals", above: pick(AMOUNTS), count: 1 + int(2) }), control("AUTH", { kind: "required_authority", above: pick(AMOUNTS), anyOf: some(ROLES, 0.4).concat(pick(ROLES)), ...scope() })];
  if (chance(0.5)) controls.push(control("DEL", { kind: "delegation_limits", maxDays: pick([10, 400]), allowed: Object.fromEntries(ROLES.map((r) => [r, some(ROLES, 0.6)])) }));
  if (chance(0.7)) controls.push(control("PAPER", { kind: "signing_authority" }));
  const both = new Set(people.map((p) => p.branch)).size === 2;
  const authority = !both ? [] : people.flatMap((p) => p.roles.filter(() => chance(0.75)).map((role) => ({
    personId: p.id, role, branches: [p.branch === "north" ? "south" : "north"], source: "test",
    ...(chance(0.25) ? { limit: pick([10, 25]) } : {}), ...(chance(0.15) ? { categories: [pick(["a", "b"])] } : {}) })));
  const ctx = tiny(people, ROLES, { authority, categories: ["a", "b"], assignment: chance(0.8) ? "any_eligible" : "reserved", controls });
  const make = (): Policy => ({
    ...policy(Array.from({ length: 1 + int(4) }, (_, i) => rule(`R${i + 1}`, pick(ROLES), pick(AMOUNTS), pick(["branch", "company"] as const), scope()))),
    enforcement: { requesterCannotApprove: chance(0.7), distinctApprovers: chance(0.7) },
    delegations: Array.from({ length: int(3) }, () => ({
      delegator: pick(people).id, delegate: pick(people).id, role: pick(ROLES), from: pick(["2026-12-01", "2026-12-23", "2026-12-24"]), to: pick(["2026-12-23", "2027-06-01", "2026-12-30"]),
      ...(chance(0.8) ? { approvedBy: pick(people).id } : {}), ...(chance(0.3) ? { limit: pick([10, 25]) } : {}), ...(chance(0.1) ? { revoked: true } : {}),
    })).filter((d) => d.from <= d.to),
  });
  const away = some(people.map((p) => p.id), 0.3);
  return { ctx, make, away, int, pick, chance, people };
}

describe("engine against an independent brute-force oracle", () => {
  it("agrees on route, feasibility and every control, for every whole and fractional amount near a limit", () => {
    const seen = { completes: 0, can_dead_end: 0, blocked: 0, violated: 0, unsure: 0, compared: 0 };
    for (let seed = 1; seed <= 1500; seed++) {
      const { ctx, make, away } = world(seed * 7919);
      const p = make();
      for (const requester of ctx.company.people.filter((x) => x.canRequest))
        for (const category of ["a", "b"])
          for (const amount of [0.01, 9.99, 10, 10.01, 20, 20.01, 25, 25.01, 30, 30.01, 999]) {
            const facts = { requesterId: requester.id, category, amount };
            const mine = evaluate(p, { ...ctx, away }, facts);
            const real = truth(p, ctx.company, ctx.controls, TODAY, facts, away);
            const where = JSON.stringify({ seed, facts, away });
            expect({ roles: mine.steps.map((s) => s.role), status: mine.feasibility.status, violated: mine.violations.map((v) => v.controlId).sort(), unsure: mine.unverified.map((v) => v.controlId).sort() }, where).toEqual(real);
            seen[real.status]++;
            seen.violated += Number(real.violated.length > 0);
            seen.unsure += Number(real.unsure.length > 0);
            seen.compared++;
          }
    }
    // The comparison is worth little unless every kind of answer came up often.
    expect(seen.compared).toBeGreaterThan(20_000);
    for (const n of [seen.completes, seen.can_dead_end, seen.blocked, seen.violated, seen.unsure]) expect(n).toBeGreaterThan(300);
  });

  it("agrees when some people have already signed", () => {
    for (let seed = 1; seed <= 300; seed++) {
      const { ctx, make, people, pick } = world(seed * 104729);
      const p = { ...make(), delegations: [] };
      const facts = { requesterId: people[0]!.id, category: "a", amount: 25 };
      const prior = [pick(people).id];
      const real = truth(p, ctx.company, ctx.controls, TODAY, facts, [], prior);
      const steps = real.roles.map((role) => ({
        role, reach: "company" as const,
        pool: people.filter((x) => x.roles.includes(role) && (x.branch === people[0]!.branch || !p.rules.some((r) => r.role === role && r.reach === "branch" && r.above < 25 && (!r.branches || r.branches.includes(people[0]!.branch)) && (!r.categories || r.categories.includes("a"))))).map((x) => ({ personId: x.id })),
      }));
      expect(explore(steps, people[0]!.id, p, ctx, prior).feasibility.status, `seed ${seed}`).toBe(real.status);
    }
  });

  it("finds a problem in a case exactly when the oracle does, and offers no repair the oracle rejects", () => {
    let repairs = 0;
    let unproven = 0;
    for (let seed = 1; seed <= 500; seed++) {
      const { ctx, make } = world(seed * 15485863);
      const strip = (p: Policy) => ({ ...p, delegations: [] });
      const [base, draft] = [strip(make()), strip(make())];
      const v = verify(base, draft, ctx);
      expect(v.issues).toEqual([]);
      const wrong = (p: Policy, f: ReturnType<typeof sample>) => {
        const t = truth(p, ctx.company, ctx.controls, TODAY, f);
        return [...(t.status === "completes" ? [] : ["route"]), ...t.violated, ...t.unsure.map((x) => `${x}?`)];
      };
      const cells = cellsFor([base, draft], ctx);
      for (const c of cells) {
        const found = v.findings.filter((f) => f.cells.some((x) => inCell(x, sample(c)))).map((f) => (f.dimension === "feasibility" ? "route" : f.dimension === "unknown" ? `${f.controlId}?` : f.controlId!));
        expect([...new Set(found)].sort(), `seed ${seed}`).toEqual([...new Set(wrong(draft, sample(c)))].sort());
      }
      for (const f of v.findings)
        for (const r of repairsFor(f, base, draft, ctx, v.findings)) {
          if (!isVerified(r)) { unproven++; continue; }
          repairs++;
          const fixed = applyOps(draft, r.ops);
          const about = f.dimension === "feasibility" ? "route" : f.dimension === "unknown" ? `${f.controlId}?` : f.controlId!;
          for (const c of cellsFor([base, draft, fixed], ctx)) {
            const facts = sample(c);
            const after = wrong(fixed, facts);
            const before = wrong(draft, facts);
            expect(after.filter((x) => !before.includes(x)), `seed ${seed} ${r.id} made a case worse`).toEqual([]);
            if (f.cells.some((x) => inCell(x, facts))) expect(after, `seed ${seed} ${r.id} left a targeted case`).not.toContain(about);
          }
        }
    }
    expect(repairs).toBeGreaterThan(300);
    expect(unproven).toBeGreaterThan(100);
  });
});
