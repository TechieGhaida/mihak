import current from "../../policies/current.json";
import { route } from "./route";
import { CATEGORIES, type Category, type OpenRequest, type Person, type Policy, type PurchaseRequest, type Role, type Signature } from "./types";

// A fictional industrial services company. All of this data is synthetic.
export const BASE_POLICY = current as Policy;

export const ORG: Person[] = [
  { id: "d-eng", branch: "dammam", roles: [], canRequest: true },
  { id: "d-ops", branch: "dammam", roles: [], canRequest: true },
  { id: "d-mgr", branch: "dammam", roles: ["manager"], canRequest: false },
  { id: "d-proc", branch: "dammam", roles: ["procurement"], canRequest: false },
  { id: "d-br", branch: "dammam", roles: ["branch"], canRequest: false },
  { id: "d-fin", branch: "dammam", roles: ["finance"], canRequest: true },
  { id: "d-ceo", branch: "dammam", roles: ["ceo"], canRequest: false },
  { id: "j-eng", branch: "jubail", roles: [], canRequest: true },
  { id: "j-ops", branch: "jubail", roles: [], canRequest: true },
  { id: "j-mgr", branch: "jubail", roles: ["manager"], canRequest: false },
  { id: "j-br", branch: "jubail", roles: ["branch"], canRequest: false },
  { id: "a-eng", branch: "ahsa", roles: [], canRequest: true },
  // A small branch: one person is both department manager and finance manager.
  { id: "a-mgr", branch: "ahsa", roles: ["manager", "finance"], canRequest: false },
  { id: "a-br", branch: "ahsa", roles: ["branch"], canRequest: false },
];

function prng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TYPICAL_WAIT: Record<Role, number> = { manager: 0.8, procurement: 1.6, branch: 1.2, finance: 2.4, ceo: 3.5 };

export function seed(): { history: PurchaseRequest[]; open: OpenRequest[] } {
  const rnd = prng(2026);
  const normal = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)]!;
  const amount = () => Math.round(Math.min(480_000, Math.max(600, Math.exp(9.75 + 1.25 * normal()))) / 10) * 10;
  const requesters = ["d-eng", "d-eng", "d-ops", "d-ops", "j-eng", "j-eng", "j-ops", "j-ops", "a-eng", "a-eng", "d-fin"];
  const sign = (r: { amount: number; category: Category; requesterId: string }): Signature[] =>
    route(BASE_POLICY, ORG, r).steps.map((s) => ({
      role: s.role,
      personId: s.personId!,
      waitDays: Math.round(TYPICAL_WAIT[s.role] * Math.exp(0.5 * normal()) * 10) / 10,
    }));

  const raw: Omit<PurchaseRequest, "id" | "signatures">[] = [];
  for (let i = 0; i < 340; i++)
    raw.push({ day: Math.floor(rnd() * 365), amount: amount(), category: pick(CATEGORIES), requesterId: pick(requesters), supplier: `S${1 + Math.floor(rnd() * 60)}` });
  // A few orders split to stay just under the 50,000 limit.
  const splits: [number, string, Category, number[]][] = [
    [41, "j-ops", "rental", [48_500, 47_200]],
    [118, "d-ops", "materials", [49_000, 46_800, 44_100]],
    [203, "j-eng", "services", [49_400, 48_900]],
    [287, "a-eng", "materials", [45_600, 19_400]],
  ];
  splits.forEach(([day, requesterId, category, parts], g) =>
    parts.forEach((a, i) => raw.push({ day: day + i * 2, amount: a, category, requesterId, supplier: `T${g + 1}` })),
  );
  raw.sort((a, b) => a.day - b.day);
  const history = raw.map((r, i) => ({ ...r, id: `PR-${String(i + 1).padStart(4, "0")}`, signatures: sign(r) }));

  const inFlight: [string, Category, number, number][] = [
    ["d-eng", "materials", 12_400, 0], ["j-eng", "rental", 31_500, 0], ["j-ops", "materials", 64_000, 1],
    ["a-eng", "services", 27_800, 0], ["d-ops", "services", 84_000, 1], ["d-ops", "it", 38_900, 0],
    ["d-eng", "services", 91_000, 0], ["d-fin", "it", 24_600, 0], ["j-eng", "materials", 8_300, 0], ["d-ops", "rental", 236_000, 2],
  ];
  const open = inFlight.map(([requesterId, category, amt, signed], i) => {
    const facts = { requesterId, category, amount: amt };
    return { ...facts, id: `PR-${String(history.length + i + 1).padStart(4, "0")}`, day: 355 + i, supplier: `S${i + 1}`, signatures: sign(facts).slice(0, signed), policyVersion: 1 };
  });
  return { history, open };
}
