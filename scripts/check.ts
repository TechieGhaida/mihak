// Policy gate for CI: exits 1 when a proposed policy breaks something the current one does not.
// Usage: npm run check -- policies/proposed.json [policies/current.json]
import { readFileSync } from "node:fs";
import { ORG, verify, type Policy } from "../src/engine";

const [draftPath = "policies/proposed.json", basePath = "policies/current.json"] = process.argv.slice(2);
const load = (p: string) => JSON.parse(readFileSync(p, "utf8")) as Policy;
const { cellCount, findings } = verify(load(basePath), load(draftPath), ORG);

console.log(`Checked ${cellCount} cases covering every possible request.`);
for (const f of findings) {
  const range = f.hi === Infinity ? `above ${f.lo}` : `${f.lo} to ${f.hi}`;
  console.log(`${f.isNew ? "NEW" : "old"}  ${f.outcome.padEnd(6)} ${f.kind} ${f.role ?? ""} @ ${f.branch}, SAR ${range}, e.g. ${f.example.requesterId} asks for ${f.example.amount}`);
}
const broken = findings.filter((f) => f.isNew).length;
console.log(broken ? `Rejected: ${broken} new problem(s).` : "Passed.");
process.exit(broken ? 1 : 0);
