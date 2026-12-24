/**
 * Breaks the engine on purpose, one line at a time, and checks that the tests notice.
 * Run from the project folder: npm run mutate
 */
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

const M: [string, string, string, string][] = [
  // file, original, broken, what it stands for
  ["evaluate", `for (const c of controlsOf(controls, "requester_cannot_approve"))`, `for (const c of controlsOf(controls, "requester_cannot_approve").slice(1))`, "ignore the self-approval control"],
  ["evaluate", "if (found.repeated)", "if (false as boolean)", "ignore the repeated-approver control"],
  ["evaluate", "roles.length < c.rule.count", "roles.length + 1 < c.rule.count", "require one approval fewer"],
  ["evaluate", "!c.rule.anyOf.some((role) => roles.includes(role))", "!c.rule.anyOf.length", "ignore required authority"],
  ["evaluate", `ctx.company.workflow.assignment === "any_eligible"`, `ctx.company.workflow.assignment === "reserved"`, "swap workflow behaviour"],
  ["verify", "if (last && last[1] === lo) last[1] = hi;", "if (last) last[1] = hi;", "join separate amount ranges"],
  ["verify", `if (after.feasibility.status === "unknown") undecided++;`, "", "hide undecided cases"],
  ["repair", "if (unresolved || worse || ", "if (unresolved || ", "allow a repair that harms another case"],
  ["repair", "if (unresolved || worse || ", "if (worse || ", "allow a repair that misses a targeted case"],
  ["repair", "if (after.issues.length) continue;", "", "allow a repair with invalid input"],
  ["delegation", `if (g.revoked) return "revoked";`, "", "honour a revoked grant"],
  ["delegation", `if (!g.approvedBy && !proposed) return "not_approved";`, "", "honour an unapproved grant"],
  ["delegation", `if (g.approvedBy === g.delegate) return "self_approved";`, "", "let a deputy approve their own grant"],
  ["delegation", "if (on < g.from || on > g.to)", "if (on < g.from || on >= g.to)", "end a grant one day early"],
  ["delegation", "if (days(g.from, g.to) > rule.maxDays) return \"too_long\";", "", "allow a grant without end"],
  ["resilience", "failing.length) stops.push", "failing.length > 1e9) stops.push", "hide joint absences"],
  ["transitions", `if (signatures.some((s, i) => asked[i] !== s.role)) return "steps_out_of_order";`, "", "accept signatures out of order"],
  ["transitions", `if (new Set(signatures.map((s) => s.role)).size !== signatures.length) return "duplicate_step";`, "", "accept a duplicated signature"],
  ["transitions", `if (allowed.length === 0) return { ...rest, class: "blocked", advice: "keep" };`, "", "hide requests that cannot finish"],
  ["release", `if (gate.some((g) => g.state === "block")) return "blocked";`, "", "ignore blocking checks"],
  ["release", `add("controls", "compliance", hard.length, "block"`, `add("controls", "compliance", hard.length, "accept"`, "let a mandatory violation be accepted"],
  ["release", `add("inputs", "unknown", v.issues.length + v.domain.undecided, "block");`, `add("inputs", "unknown", 0, "block");`, "ignore unknown input"],
  ["release", `if (canonical(fresh) !== canonical(evidence)) throw new ReleaseRefused("stale");`, "", "trust edited evidence"],
  ["release", ` || evidence.fingerprint !== (await fingerprint(input))`, "", "ignore the fingerprint"],
  ["release", `if (authorId === approverId) return "same_person";`, "", "let the author approve"],
  ["release", `return "approver_is_deputy";`, `return null as never;`, "let a deputy approve their own authority"],
  ["release", `if ((await firstTampered(ledger)) >= 0) throw new ReleaseRefused("tampered");`, "", "build on an edited history"],
  ["validate", `if (set.company !== company.id) c.add("wrong_company", "controls.company");`, "", "accept another company's controls"],
  ["validate", `if (!set.controls.some((x) => x.level === "mandatory")) c.add("no_mandatory_controls", "controls");`, "", "accept an empty control set"],
  ["validate", "&& n >= 0 &&", "&&", "accept negative money"],
  ["validate", "Number(n.toFixed(minorUnits)) === n", "true", "accept fractions of a halala"],
  ["memo", `if (roles.length > 1) return fail("several_roles");`, "", "pick the first of two roles"],
  ["memo", `if (doubtful) return fail(doubtful);`, "", "ignore negation and exceptions"],
  ["memo", `return words.length ? fail("unknown_words", words) : reading;`, "return reading;", "ignore words it does not know"],
  ["authority", `if (entries.length === 0) return "unknown";`, `if (entries.length === 0) return "authorized";`, "trust the role when nothing is on record"],
  ["authority", `? "authorized" : "not_authorized";`, `? "authorized" : "unknown";`, "soften a refusal to unknown"],
  ["authority", " && (a.limit === undefined || r.amount <= a.limit)", "", "ignore the authority limit"],
  ["repair", ` || signers.some((s) => s.status === "not_authorized")`, "", "offer a repair by an unauthorized signer"],
  ["repair", `needs: of("unknown")`, "needs: []", "present an unproven repair as verified"],
  ["evaluate", "authorityFor(company, s.for ?? s.personId,", "authorityFor(company, s.personId,", "give a deputy their own authority"],
  ["release", `add("authority", "unknown", unverified.length, "block"`, `add("authority", "unknown", unverified.length, "accept"`, "let unknown authority be accepted"],
  ["release", `add("proposed", "unknown", input.memo?.proposed?.filter((p) => !p.confirmed).length ?? 0, "block")`, "", "release a proposed rule nobody confirmed"],
  ["transitions", `![...violations, ...unverifiedOf(found, ctx)]`, "!violations", "move a request to an unknown authority"],
  ["memo", `if (op.type === "add_rule" && ruleFor(r, policy)) return "not_interpreted";`, "", "add a second rule beside the one to change"],
  ["replay", "e.steps.some((s) => s.personId &&", "e.steps.every((s) => s.personId &&", "miscount cross-branch work"],
];
const mutants = M;
/** These cannot change an answer, because a second check covers them. */
const COVERED = ["allow a repair with invalid input", "ignore the fingerprint"];
const root = ".mutate";
rmSync(root, { recursive: true, force: true });
const once = (dir: string, files: string[]) => new Promise<{ failed: boolean; first: string; timeout: boolean }>((done) => {
  const p = spawn(process.execPath, ["node_modules/vitest/vitest.mjs", "run", ...files, "--root", dir, "--dir", `${dir}/tests`, "--bail", "1", "--testTimeout", "120000"], { env: { ...process.env, NO_COLOR: "1" } });
  let out = "";
  p.stdout.on("data", (d) => (out += d));
  p.stderr.on("data", (d) => (out += d));
  p.on("close", (code) => done({ failed: code !== 0, timeout: /TestTimeoutError/.test(out) || !/AssertionError|TypeError|ReferenceError|Error:/.test(out), first: /FAIL\s+(.+)/.exec(out)?.[1] ?? out.slice(-200) }));
});
/** The quick files first. The slow ones only have to run for a change the quick ones miss. */
const run = async (dir: string) => {
  const quick = await once(dir, ["regression", "release"]);
  return quick.failed ? quick : once(dir, ["oracle", "engine", "absence", "limit"]);
};
const results: string[] = [];
let next = 0, survived = 0;
async function worker(id: number) {
  const dir = `${root}/${id}`;
  mkdirSync(dir, { recursive: true });
  for (const f of ["src", "tests", "policies", "server", "scripts", "vite.config.ts", "tsconfig.json", "package.json"]) if (existsSync(f)) cpSync(f, `${dir}/${f}`, { recursive: true });
  if (id === 0) {
    const clean = await run(dir);
    if (clean.failed) throw new Error("The tests fail before any change: " + clean.first);
    results[mutants.length] = "unchanged engine: all tests pass";
  }
  while (next < mutants.length) {
    const n = next++;
    const [file, from, to, what] = mutants[n]!;
    const path = `${dir}/src/engine/${file}.ts`;
    const text = readFileSync(path, "utf8");
    if (text.split(from).length !== 2) { results[n] = `NOT APPLIED ${file}: ${what}`; continue; }
    writeFileSync(path, text.replace(from, () => to));
    const r = await run(dir);
    writeFileSync(path, text);
    const covered = COVERED.includes(what);
    if (r.failed && r.timeout) throw new Error(`Not a real failure, a test ran out of time: ${what}`);
    if (!r.failed && !covered) survived++;
    results[n] = `${r.failed ? "caught  " : covered ? "same    " : "SURVIVED"} ${file}: ${what}${r.failed ? `  <- ${r.first.trim()}` : ""}`;
  }
}
try {
  await Promise.all([0, 1, 2, 3].map(worker));
} finally {
  rmSync(root, { recursive: true, force: true });
}
console.log(results.join("\n"));
console.log(`${mutants.length} changes, ${survived} not noticed`);
