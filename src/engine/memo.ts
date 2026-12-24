import type { Op } from "./ops";
import type { Company, Named, Policy, Role } from "./types";
import { isMoney } from "./validate";

export interface Proposal {
  ops: { op: Op; quote: string }[];
  unresolved: { quote: string }[];
}

/** Why a sentence was not turned into a rule. */
export type Doubt =
  | "no_rule" | "no_amount" | "negation" | "exception" | "upper_bound" | "permission" | "condition" | "inclusive"
  | "several_amounts" | "several_roles" | "other_currency" | "no_operator" | "no_obligation" | "unknown_words"
  | "wrong_role" | "wrong_scope" | "not_interpreted" | "conflict";

export type Rejection = "quote_not_in_memo" | "number_not_in_quote" | "unknown_rule" | "bad_amount" | "unsupported_edit";

/** A sentence a person still has to decide on. `suggestion` holds edits a reader proposed but could not justify. */
export interface OpenQuestion {
  quote: string;
  doubt: Doubt;
  /** The words nobody interpreted. */
  words?: string[];
  suggestion?: Op[];
}

export interface CheckedProposal {
  ops: { op: Op; quote: string }[];
  /** Sentences the policy already satisfies. */
  confirmed: string[];
  unresolved: OpenQuestion[];
  rejected: { op: Op; quote: string; reason: Rejection }[];
}

const squash = (s: string) => s.replace(/\s+/g, " ").trim();

function latinDigits(s: string): string {
  return s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/٬/g, ",")
    .replace(/٫/g, ".");
}

const AMOUNT = /(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*(ألفا|الفا|ألف|الف|آلاف|الاف|مليون|million|thousand|[kK](?![a-z]))?/g;

/** Every amount written in the text, with "20 ألف", "20k" and "٢٠٬٠٠٠" all read as 20000. */
export function amountsIn(text: string): number[] {
  return [...latinDigits(text).matchAll(AMOUNT)].map((m) => {
    const n = Number(m[1]!.replace(/,/g, ""));
    if (!m[2]) return n;
    return Math.round(n * (/مليون|million/.test(m[2]) ? 1_000_000 : 1000) * 1000) / 1000;
  });
}

/** Lower case, Latin digits, no diacritics, one spelling of alef. Used for matching only, never shown. */
const plain = (s: string) => latinDigits(s).normalize("NFC").replace(/[\u064B-\u0652\u0670\u0640]/g, "").replace(/[أإآ]/g, "ا").toLowerCase();

export const sentencesOf = (memo: string) => memo.split(/(?<!\d)[.؛;!?؟\n]|[.؛;!?؟\n](?!\d)/).map(squash).filter(Boolean);

/** A whole word or phrase. Arabic words may carry the usual one-letter prefixes and the article. */
function phrase(list: string): RegExp {
  const words = list.split("|").map((w) => w.trim());
  const en = words.filter((w) => /[a-z]/.test(w));
  const ar = words.filter((w) => !/[a-z]/.test(w)).map(plain);
  const parts: string[] = [];
  if (en.length) parts.push(`(?<![a-z])(?:${en.join("|")})(?![a-z])`);
  if (ar.length) parts.push(`(?<![\\u0621-\\u064A])(?:[وف]?[بلك]?(?:ال|ل)?)(?:${ar.join("|")})(?![\\u0621-\\u064A])`);
  return new RegExp(parts.join("|"), "g");
}

/** Words that change or limit the meaning of a sentence. The first match names the doubt. */
const HAZARDS: [Doubt, RegExp][] = [
  ["exception", phrase("except|excepting|exception|exceptions|unless|excluding|excludes|exclude|other than|apart from|save for|but|الا|استثناء|يستثنى|تستثنى|ما عدا|ماعدا|عدا|سوى")],
  ["inclusive", phrase("or more|and above|or above|at least|not less than|no less than|minimum|starting from|فاكثر|على الاقل|لا تقل|لا يقل|ابتداء|كحد ادنى")],
  ["upper_bound", phrase("up to|below|under|less than|at most|no more than|not more than|lower than|not exceed|not exceeding|maximum|اقل من|حتى|حد اقصى|تحت|لا تتجاوز|لا يتجاوز|لا تزيد|لا يزيد|ما دون")],
  ["negation", phrase("not|no|never|without|neither|nor|cannot|[a-z]+n't|[a-z]+n’t|no longer|waive|waives|waived|exempt|exempts|exempted|remove|removes|removed|cancel|cancels|cancelled|canceled|stop|stops|لا|ليس|ليست|لن|لم|دون|بدون|غير|عدم|بلا|يعفى|تعفى|اعفاء|معفى|معفاة|الغاء|يلغى|تلغى")],
  ["permission", phrase("may|can|might|could|should|optional|optionally|يجوز|يمكن|يحق|قد|بامكان|يفضل")],
  ["condition", phrase("if|when|whenever|while|during|until|till|effective|temporary|temporarily|emergency|emergencies|urgent|in case|subject to|provided|only|after|before|within|instead of|instead|replace|replaces|replaced|rather than|اذا|حال|عند|خلال|مؤقت|مؤقتا|طارئ|طارئة|طوارئ|عاجل|عاجلة|لمدة|اعتبارا|شرط|شريطة|فقط|حين|لو|بدل|بدلا|عوضا|يستبدل|تستبدل|قبل|بعد")],
  ["several_roles", phrase("or|either|and/or|او|اما")],
  ["other_currency", /[$€£%]|(?<![a-z])(?:usd|eur|gbp|dollars?|euros?|percent)(?![a-z])|دولار|يورو|بالمئة|بالمائة/g],
];
const OPERATOR = phrase("above|over|exceed|exceeds|exceeding|more than|greater than|beyond|higher than|فوق|تتجاوز|يتجاوز|تجاوز|تجاوزت|تزيد|يزيد|تفوق|يفوق|اكثر من|اعلى من");
const OBLIGATION = phrase("must|shall|requires|require|required|has to|have to|needs|need|approves|approve|approved|approval|signs|sign|signed|mandatory|يشترط|تشترط|يلزم|يجب|اعتماد|يعتمد|موافقة|يوافق|توقيع|يوقع");
const BRANCH_ONLY = phrase("of the branch|of that branch|of the same branch|branch's|للفرع|في الفرع|في فرعه|الفرع نفسه");
/** Words that add nothing to the rule. Anything outside this list and the lists above is a word nobody interpreted. */
const NEUTRAL = phrase("the|a|an|of|on|for|to|by|from|in|with|and|is|are|be|it|its|that|which|this|all|any|each|every|also|will|new|now|purchase|purchases|purchasing|request|requests|order|orders|contract|contracts|value|values|valued|worth|amount|amounts|amounting|cost|costs|costing|sar|sr|riyal|riyals|على|عن|من|في|الى|كل|جميع|اي|طلب|طلبات|شراء|مشتريات|عقد|عقود|امر|اوامر|قيمة|قيمته|قيمتها|مبلغ|مبلغه|مبلغها|ريال|ريالا|ريالات|كما|ايضا|التي|الذي|ان|هو|هي|يكون|تكون|هذا|هذه|لدى|ما|و");

/** A word written in capitals in the company file, such as IT, only counts in capitals. It is swapped for a token first. */
const token = (w: string) => `\u00a7${[...w].map((c) => String(c.charCodeAt(0)).replace(/\d/g, (d) => "abcdefghij"[Number(d)]!)).join("-")}\u00a7`;
const isCapital = (w: string) => /[A-Z]/.test(w);
const escape = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function wordsOf(x: Named): RegExp {
  const words = x.words?.length ? x.words : Object.values(x.label).map((w) => w.toLowerCase());
  const usual = words.filter((w) => !isCapital(w)).map(escape);
  const tokens = words.filter(isCapital).map(token);
  return new RegExp([usual.length ? phrase(usual.join("|")).source : "", ...tokens].filter(Boolean).join("|"), "g");
}
const has = (re: RegExp, s: string) => { re.lastIndex = 0; return re.test(s); };

interface Reading {
  roles: Role[];
  amounts: number[];
  branches: string[];
  categories: string[];
  branchOnly: boolean;
  doubt?: Doubt;
  words?: string[];
}

/** Read one sentence completely, or say what stopped it from being read. */
function understand(sentence: string, company: Company): Reading {
  const capitals = [...company.roles, ...company.branches, ...company.categories].flatMap((x) => (x.words ?? []).filter(isCapital));
  const text = plain(capitals.reduce((s, w) => s.replace(new RegExp(`(?<![A-Za-z])${escape(w)}(?![A-Za-z])`, "g"), token(w)), sentence));
  // Longest names first, so "finance manager" is not read as something shorter inside it.
  let rest = text;
  const find = (defs: Named[]) => defs.filter((d) => {
    const re = wordsOf(d);
    const hit = has(re, rest);
    re.lastIndex = 0;
    rest = rest.replace(re, " ");
    return hit;
  }).map((d) => d.id);
  const roles = find(company.roles);
  const amounts = amountsIn(rest);
  const doubtful = HAZARDS.find(([, re]) => has(re, rest))?.[0];
  const branchOnly = has(BRANCH_ONLY, rest);
  const branches = find(company.branches);
  const categories = find(company.categories);
  const reading: Reading = { roles, amounts, branches, categories, branchOnly };
  const fail = (doubt: Doubt, words?: string[]): Reading => ({ ...reading, doubt, ...(words ? { words } : {}) });

  if (roles.length === 0 && amounts.length === 0) return fail("no_rule");
  if (doubtful) return fail(doubtful);
  if (roles.length === 0) return fail("no_rule");
  if (roles.length > 1) return fail("several_roles");
  if (amounts.length === 0) return fail("no_amount");
  if (amounts.length > 1) return fail("several_amounts");
  if (!has(OPERATOR, rest)) return fail("no_operator");
  if (!has(OBLIGATION, rest)) return fail("no_obligation");
  for (const re of [new RegExp(AMOUNT.source, "g"), BRANCH_ONLY, OPERATOR, OBLIGATION, NEUTRAL]) {
    re.lastIndex = 0;
    rest = rest.replace(re, " ");
  }
  const words = rest.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return words.length ? fail("unknown_words", words) : reading;
}

const same = (a: string[] = [], b: string[] = []) => [...a].sort().join() === [...b].sort().join();

/** Does the edit say what the sentence says? */
function mismatch(op: Op, r: Reading, policy: Policy, company: Company): Doubt | undefined {
  const rule = "ruleId" in op ? policy.rules.find((x) => x.id === op.ruleId) : undefined;
  const role = op.type === "add_rule" ? op.role : rule?.role;
  if (role !== r.roles[0]) return "wrong_role";
  const scope = op.type === "add_rule" ? op : op.type === "set_branches" ? { branches: op.branches, categories: rule?.categories } : rule;
  if (!same(scope?.branches, r.branches) || !same(scope?.categories, r.categories)) return "wrong_scope";
  // A second rule beside the one it should change could leave a raised limit without effect.
  if (op.type === "add_rule" && ruleFor(r, policy)) return "not_interpreted";
  const usual = company.roles.find((x) => x.id === role)?.reach;
  const reach = op.type === "set_reach" || op.type === "add_rule" ? op.reach : undefined;
  if (reach && reach !== (r.branchOnly ? "branch" : (rule?.reach ?? usual))) return "wrong_scope";
  if (op.type === "remove_rule" || op.type === "set_enforcement" || op.type === "set_delegations") return "not_interpreted";
  return undefined;
}

const EDITABLE: Op["type"][] = ["set_threshold", "set_reach", "set_branches", "add_rule", "remove_rule"];

/**
 * The gate between any reader, automated or not, and the policy. An edit has to
 * quote the memo, and the whole sentence around the quote has to say the same
 * thing: same role, same scope, one amount, "above", and no word left over that
 * could change it. Otherwise the edit becomes a suggestion for a person. Every
 * sentence ends up as a rule, as already satisfied, or as an open question.
 */
export function checkProposal(memo: string, policy: Policy, p: Proposal, company: Company): CheckedProposal {
  const text = squash(memo);
  const sentences = sentencesOf(memo);
  const out: CheckedProposal = { ops: [], confirmed: [], unresolved: [], rejected: [] };
  const accepted = new Map<string, { op: Op; quote: string }[]>();
  const suggested = new Map<string, Op[]>();
  const doubts = new Map<string, Doubt>();

  for (const item of p.ops) {
    const { op } = item;
    const quote = squash(item.quote);
    const home = sentences.filter((s) => quote && (s.includes(quote) || quote.includes(s)));
    let reason: Rejection | undefined;
    if (!EDITABLE.includes(op.type)) reason = "unsupported_edit";
    else if (!quote || !text.includes(quote) || home.length === 0) reason = "quote_not_in_memo";
    else if ("ruleId" in op && !policy.rules.some((r) => r.id === op.ruleId)) reason = "unknown_rule";
    else if ("above" in op) {
      if (!isMoney(op.above, company.minorUnits)) reason = "bad_amount";
      else if (!amountsIn(quote).includes(op.above)) reason = "number_not_in_quote";
    }
    if (reason) {
      out.rejected.push({ op, quote, reason });
      continue;
    }
    const sentence = home[0]!;
    const r = understand(sentence, company);
    const doubt = home.length > 1 ? "not_interpreted" : (r.doubt ?? mismatch(op, r, policy, company));
    if (doubt) {
      doubts.set(sentence, doubt);
      suggested.set(sentence, [...(suggested.get(sentence) ?? []), op]);
    } else accepted.set(sentence, [...(accepted.get(sentence) ?? []), { op, quote }]);
  }

  // Two sentences that set the same limit differently cannot both be right.
  const target = (op: Op) => ("ruleId" in op ? `${op.type}|${op.ruleId}` : op.type === "add_rule" ? `add|${op.role}|${op.branches ?? ""}|${op.categories ?? ""}` : "");
  const all = [...accepted].flatMap(([s, items]) => items.map((i) => ({ s, ...i })));
  for (const a of all)
    if (all.some((b) => b.s !== a.s && target(a.op) === target(b.op) && JSON.stringify(a.op) !== JSON.stringify(b.op))) {
      doubts.set(a.s, "conflict");
      suggested.set(a.s, accepted.get(a.s)?.map((i) => i.op) ?? suggested.get(a.s) ?? []);
      accepted.delete(a.s);
    }

  const flagged = p.unresolved.map((u) => squash(u.quote)).filter(Boolean);
  for (const s of sentences) {
    const mine = accepted.get(s);
    const r = understand(s, company);
    const doubtedByReader = flagged.some((q) => s.includes(q) || q.includes(s));
    if (mine && !doubtedByReader) {
      out.ops.push(...mine);
      continue;
    }
    if (!mine && !doubts.has(s) && !doubtedByReader && !r.doubt && alreadyTrue(r, policy)) {
      out.confirmed.push(s);
      continue;
    }
    const suggestion = [...(suggested.get(s) ?? []), ...(mine ?? []).map((i) => i.op)];
    out.unresolved.push({
      quote: s,
      doubt: doubts.get(s) ?? r.doubt ?? "not_interpreted",
      ...(r.words ? { words: r.words } : {}),
      ...(suggestion.length ? { suggestion } : {}),
    });
  }
  return out;
}

const ruleFor = (r: Reading, policy: Policy) => policy.rules.find((x) => x.role === r.roles[0] && same(x.branches, r.branches) && same(x.categories, r.categories));
const alreadyTrue = (r: Reading, policy: Policy) => {
  const rule = ruleFor(r, policy);
  return !!rule && rule.above === r.amounts[0] && (!r.branchOnly || rule.reach === "branch");
};

/**
 * Offline reader for plainly worded memos. It understands one sentence shape,
 * "<role> must approve <scope> above <amount>", and hands everything else back.
 */
export function readMemoLocally(memo: string, policy: Policy, company: Company): Proposal {
  const out: Proposal = { ops: [], unresolved: [] };
  for (const quote of sentencesOf(memo)) {
    const r = understand(quote, company);
    if (r.doubt) {
      out.unresolved.push({ quote });
      continue;
    }
    const role = r.roles[0]!;
    const above = r.amounts[0]!;
    const existing = ruleFor(r, policy);
    if (existing) {
      if (existing.above !== above) out.ops.push({ op: { type: "set_threshold", ruleId: existing.id, above }, quote });
      if (r.branchOnly && existing.reach !== "branch") out.ops.push({ op: { type: "set_reach", ruleId: existing.id, reach: "branch" }, quote });
    } else {
      const reach = r.branchOnly ? "branch" : company.roles.find((x) => x.id === role)!.reach;
      out.ops.push({ op: { type: "add_rule", role, above, reach, branches: r.branches, categories: r.categories }, quote });
    }
  }
  return out;
}
