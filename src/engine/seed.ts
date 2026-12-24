import companyFile from "../../policies/company.json";
import controlsFile from "../../policies/controls.json";
import current from "../../policies/current.json";
import type { ControlSet } from "./controls";
import { evaluate, type Context } from "./evaluate";
import type { Category, Company, OpenRequest, Policy, PurchaseRequest, Role, Signature } from "./types";

// A fictional industrial services company. All of this data is synthetic.
export const COMPANY = companyFile as unknown as Company;
export const CONTROLS = controlsFile as unknown as ControlSet;
export const BASE_POLICY = current as Policy;
export const contextOn = (on: string): Context => ({ company: COMPANY, controls: CONTROLS, on });

function prng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CATEGORIES: Category[] = ["materials", "rental", "services", "it"];
const TYPICAL_WAIT: Record<Role, number> = { manager: 0.8, procurement: 1.6, branch: 1.2, finance: 2.4, ceo: 3.5 };

export function seed(): { history: PurchaseRequest[]; open: OpenRequest[] } {
  const rnd = prng(2026);
  const normal = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)]!;
  const amount = () => Math.round(Math.min(480_000, Math.max(600, Math.exp(9.75 + 1.25 * normal()))) / 10) * 10;
  const requesters = ["r-eng", "r-eng", "r-ops", "r-ops", "j-eng", "j-eng", "j-ops", "j-ops", "d-eng", "d-eng", "r-fin"];
  const sign = (r: { amount: number; category: Category; requesterId: string }): Signature[] =>
    evaluate(BASE_POLICY, contextOn("2026-01-01"), r).steps.map((s) => ({
      role: s.role,
      personId: s.personId!,
      waitDays: Math.round(TYPICAL_WAIT[s.role]! * Math.exp(0.5 * normal()) * 10) / 10,
    }));

  const raw: Omit<PurchaseRequest, "id" | "signatures">[] = [];
  for (let i = 0; i < 340; i++)
    raw.push({ day: Math.floor(rnd() * 365), amount: amount(), category: pick(CATEGORIES), requesterId: pick(requesters), supplier: `S${1 + Math.floor(rnd() * 60)}` });
  // A few orders split to stay just under the 50,000 limit.
  const splits: [number, string, Category, number[]][] = [
    [41, "j-ops", "rental", [48_500, 47_200]],
    [118, "r-ops", "materials", [49_000, 46_800, 44_100]],
    [203, "j-eng", "services", [49_400, 48_900]],
    [287, "d-eng", "materials", [45_600, 19_400]],
  ];
  splits.forEach(([day, requesterId, category, parts], g) =>
    parts.forEach((a, i) => raw.push({ day: day + i * 2, amount: a, category, requesterId, supplier: `T${g + 1}` })),
  );
  raw.sort((a, b) => a.day - b.day);
  const history = raw.map((r, i) => ({ ...r, id: `PR-${String(i + 1).padStart(4, "0")}`, signatures: sign(r) }));

  const inFlight: [string, Category, number, number][] = [
    ["r-eng", "materials", 12_400, 0], ["j-eng", "rental", 31_500, 0], ["j-ops", "materials", 64_000, 1],
    ["d-eng", "services", 27_800, 0], ["r-ops", "services", 84_000, 1], ["r-ops", "it", 38_900, 0],
    ["r-eng", "services", 91_000, 0], ["r-fin", "it", 24_600, 0], ["j-eng", "materials", 8_300, 0], ["r-ops", "rental", 236_000, 2],
  ];
  const open = inFlight.map(([requesterId, category, amt, signed], i) => {
    const facts = { requesterId, category, amount: amt };
    return { ...facts, id: `PR-${String(history.length + i + 1).padStart(4, "0")}`, day: 355 + i, supplier: `S${i + 1}`, signatures: sign(facts).slice(0, signed), policyVersion: 1 };
  });
  return { history, open };
}
