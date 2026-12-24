import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { COMPANY } from "../src/engine";
import { CURRENT, edit, FIXED } from "./helpers";

const dir = mkdtempSync(join(tmpdir(), "rulesight-"));
const save = (name: string, x: unknown) => { const p = join(dir, name); writeFileSync(p, JSON.stringify(x)); return p; };
const run = (...args: string[]) => spawnSync(process.execPath, ["--import", "tsx", "scripts/check.ts", ...args], { encoding: "utf8" });

it("uses a separate exit code for pass, violation, unknown and failure", { timeout: 60_000 }, () => {
  expect(run(save("fixed.json", FIXED)).status).toBe(0);
  expect(run("policies/proposed.json").status).toBe(1);
  expect(run(save("no-ceo.json", edit(CURRENT, { type: "remove_rule", ruleId: "R4" }))).status).toBe(1);
  const odd = run(save("odd.json", { ...CURRENT, controls: {} }));
  expect([odd.status, odd.stdout.includes("controls_in_policy")]).toEqual([2, true]);
  const bare = save("no-register.json", { ...COMPANY, authority: undefined });
  const unknown = run("policies/current.json", "--company", bare);
  expect([unknown.status, unknown.stdout.includes("unverified_authority finance @ jeddah")]).toEqual([2, true]);
  expect(run("policies/proposed.json", "--company", bare).status).toBe(1);
  expect(run("missing.json").status).toBe(3);
  expect(run("policies/proposed.json", "--skip-controls", "yes").status).toBe(3);
});

it("confirms evidence only while nothing has changed", { timeout: 60_000 }, () => {
  const draft = save("draft.json", FIXED);
  const evidence = join(dir, "evidence.json");
  expect(run(draft, "--on", "2026-12-23", "--evidence", evidence).status).toBe(0);
  expect(JSON.parse(readFileSync(evidence, "utf8")).fingerprint).toMatch(/^[0-9a-f]{64}$/);
  expect(run(draft, "--on", "2026-12-23", "--confirm", evidence).status).toBe(0);
  expect(run(draft, "--on", "2026-12-24", "--confirm", evidence).status).toBe(2);
  save("draft.json", edit(FIXED, { type: "set_threshold", ruleId: "R2", above: 25_000 }));
  expect(run(draft, "--on", "2026-12-23", "--confirm", evidence).status).toBe(2);
});
