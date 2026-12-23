import type { Op } from "./ops";
import { BRANCHES, CATEGORIES, type Branch, type Category, type Policy, type Role } from "./types";

export interface Proposal {
  ops: { op: Op; quote: string }[];
  unresolved: { quote: string }[];
}

export type Rejection = "quote_not_in_memo" | "number_not_in_quote" | "unknown_rule" | "bad_amount";
export interface CheckedProposal extends Proposal {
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

/** Every amount written in the text, with "20 ألف", "20k" and "٢٠٬٠٠٠" all read as 20000. */
export function amountsIn(text: string): number[] {
  const re = /(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(ألف|الف|آلاف|مليون|million|thousand|[kK]\b)?/g;
  return [...latinDigits(text).matchAll(re)].map((m) => {
    const n = Number(m[1]!.replace(/,/g, ""));
    if (!m[2]) return n;
    return n * (/مليون|million/.test(m[2]) ? 1_000_000 : 1000);
  });
}

/**
 * The gate between any reader, automated or not, and the policy.
 * An edit must point at words that are really in the memo, and an amount must
 * be written in those words. Anything else is dropped and shown to the user.
 */
export function checkProposal(memo: string, policy: Policy, p: Proposal): CheckedProposal {
  const text = squash(memo);
  const out: CheckedProposal = { ops: [], unresolved: p.unresolved, rejected: [] };
  for (const item of p.ops) {
    const { op } = item;
    const quote = squash(item.quote);
    let reason: Rejection | undefined;
    if (!quote || !text.includes(quote)) reason = "quote_not_in_memo";
    else if ("ruleId" in op && !policy.rules.some((r) => r.id === op.ruleId)) reason = "unknown_rule";
    else if ("above" in op) {
      if (!Number.isFinite(op.above) || op.above < 0) reason = "bad_amount";
      else if (op.above > 0 && !amountsIn(quote).includes(op.above)) reason = "number_not_in_quote";
    }
    if (reason) out.rejected.push({ op, quote, reason });
    else out.ops.push({ op, quote });
  }
  return out;
}

const ROLE_WORDS: [Role, RegExp][] = [
  ["finance", /المدير المالي|مدير مالي|مدير المالية|finance manager|cfo/i],
  ["procurement", /مدير المشتريات|procurement manager/i],
  ["branch", /مدير الفرع|branch manager/i],
  ["ceo", /الرئيس التنفيذي|chief executive|\bceo\b/i],
  ["manager", /مدير الإدارة|مدير الادارة|department manager/i],
];
const BRANCH_WORDS: Record<Branch, RegExp> = {
  dammam: /الدمام|dammam/i,
  jubail: /الجبيل|jubail/i,
  ahsa: /الأحساء|الاحساء|ahsa/i,
};
const CATEGORY_WORDS: Record<Category, RegExp> = {
  materials: /مواد|materials/i,
  rental: /تأجير|إيجار|rental/i,
  services: /خدمات|services?\b/i,
  it: /تقنية|\bIT\b/,
};

/**
 * Offline reader for plainly worded memos. It understands one sentence shape,
 * "<role> signs above <amount>", and hands everything else back unresolved.
 */
export function readMemoLocally(memo: string, policy: Policy): Proposal {
  const out: Proposal = { ops: [], unresolved: [] };
  const sentences = memo.split(/(?<!\d)[.؛\n]|[.؛\n](?!\d)/).map(squash).filter(Boolean);
  for (const quote of sentences) {
    const role = ROLE_WORDS.find(([, re]) => re.test(quote))?.[0];
    const above = amountsIn(quote).at(-1);
    if (!role || above === undefined) {
      out.unresolved.push({ quote });
      continue;
    }
    const branches = BRANCHES.filter((b) => BRANCH_WORDS[b].test(quote));
    const categories = CATEGORIES.filter((c) => CATEGORY_WORDS[c].test(quote));
    const branchOnly = role !== "branch" && /للفرع|في الفرع|في فرعه|of the branch|branch's/i.test(quote);
    const existing = policy.rules.find(
      (r) => r.role === role && (r.branches ?? []).join() === branches.join() && (r.categories ?? []).join() === categories.join(),
    );
    if (existing) {
      if (existing.above !== above) out.ops.push({ op: { type: "set_threshold", ruleId: existing.id, above }, quote });
      if (branchOnly && existing.reach !== "branch")
        out.ops.push({ op: { type: "set_reach", ruleId: existing.id, reach: "branch" }, quote });
    } else {
      const reach = branchOnly || role === "branch" || role === "manager" ? "branch" : "company";
      out.ops.push({ op: { type: "add_rule", role, above, reach, branches, categories }, quote });
    }
  }
  return out;
}
