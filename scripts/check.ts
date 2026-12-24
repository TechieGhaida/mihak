/**
 * Policy gate for a delivery pipeline.
 *
 *   npm run check -- policies/proposed.json [policies/current.json]
 *     --company <file>    company definition   (default policies/company.json)
 *     --controls <file>   control framework    (default policies/controls.json)
 *     --on <YYYY-MM-DD>   date to check for    (default today)
 *     --evidence <file>   write the result, tied to a hash of every input
 *     --confirm <file>    fail unless this earlier result still describes these inputs
 *
 * Exit codes: 0 checks passed, 1 a new problem or a mandatory control violation,
 * 2 input that cannot be judged or a stale result, 3 the tool itself failed.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { canonical, collectEvidence, assess, type Company, type ControlSet, type Evidence, type Policy, type ReleaseInput } from "../src/engine";

async function main(): Promise<number> {
  const options: Record<string, string> = {};
  const files: string[] = [];
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (!a.startsWith("--")) files.push(a);
    else {
      if (!["company", "controls", "on", "evidence", "confirm"].includes(a.slice(2)) || args[i + 1] === undefined) throw new Error(`Unknown or incomplete option ${a}`);
      options[a.slice(2)] = args[++i]!;
    }
  }
  const load = <T>(path: string) => JSON.parse(readFileSync(path, "utf8")) as T;
  const base = load<Policy>(files[1] ?? "policies/current.json");
  const input: ReleaseInput = {
    company: load<Company>(options.company ?? "policies/company.json"),
    controls: load<ControlSet>(options.controls ?? "policies/controls.json"),
    on: options.on ?? new Date().toISOString().slice(0, 10),
    versions: [base],
    draft: load<Policy>(files[0] ?? "policies/proposed.json"),
    history: [], open: [], moves: {}, parent: "",
  };
  const result = assess(input);
  const { verification: v, gate, absences, joint } = result;
  const say = (label: string, text: string) => console.log(`${label.padEnd(12)} ${text}`);

  for (const i of v.issues) say("UNKNOWN", `${i.where}: ${i.code}`);
  if (v.issues.length) {
    console.log("Not judged: the input contains something the engine does not support.");
    return 2;
  }
  const { cells, requesters, categories, bands, undecided } = v.domain;
  say("Checked", `${cells} cases (${requesters} requesters x ${categories} categories x ${bands} amount ranges), all the distinct approval scenarios within the supported policy model`);
  if (undecided) say("UNKNOWN", `${undecided} cases are too complex to decide`);
  for (const dimension of ["feasibility", "compliance", "unknown"] as const) {
    if (dimension !== "unknown") say(dimension, v[dimension]);
    else if (v.findings.some((f) => f.dimension === "unknown")) say("UNKNOWN", "a control cannot be judged from the data supplied");
    for (const f of v.findings.filter((x) => x.dimension === dimension)) {
      const ranges = f.bands.map(([lo, hi]) => (hi === Infinity ? `above ${lo}` : `${lo} to ${hi}`)).join(" and ");
      say(f.isNew ? "  NEW" : "  existing", `${[f.controlId, f.kind, f.role].filter(Boolean).join(" ")} @ ${f.branch}, ${input.company.currency} ${ranges}, e.g. ${f.example.requesterId} asks for ${f.example.amount}`);
    }
  }
  for (const g of v.faultyGrants) say("  NEW", `grant ${g.grant.delegator} to ${g.grant.delegate} for ${g.grant.role}: ${g.fault}`);
  const uncovered = absences.filter((a) => !a.covered);
  say("resilience", `${uncovered.length} approvers whose absence stops work, ${joint.stops.length} of ${joint.tested} pairs`);
  say("not checked", "memo questions and open requests, which this command does not receive");

  const evidence = await collectEvidence(input, result);
  if (options.confirm) {
    const same = canonical(load<Evidence>(options.confirm)) === canonical(evidence);
    say("evidence", same ? "still describes these inputs" : "STALE: the policy, controls, company, date or engine changed since");
    if (!same) return 2;
  }
  if (options.evidence) {
    writeFileSync(options.evidence, JSON.stringify(evidence, null, 2) + "\n");
    say("evidence", `${evidence.fingerprint} written to ${options.evidence}`);
  }
  const blocking = gate.filter((g) => g.state === "block");
  console.log(blocking.length ? `Rejected: ${blocking.map((g) => `${g.id} (${g.count})`).join(", ")}.` : "No blocking finding.");
  for (const g of gate.filter((x) => x.state === "accept")) console.log(`Needs a named acceptance at release: ${g.id} (${g.count}).`);
  // A proven problem outranks an unknown one. Both stop a release.
  return blocking.some((g) => g.dimension !== "unknown") ? 1 : blocking.length ? 2 : 0;
}

main().then((code) => process.exit(code), (e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(3);
});
