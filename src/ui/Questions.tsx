import { COMPANY, type Op } from "../engine";
import { num } from "./text";
import type { Workbench } from "./useWorkbench";

/** Sentences of the memo that are not rules yet. Each one needs an answer before release. */
export function Questions({ w }: { w: Workbench }) {
  const { t, reading: r } = w;
  if (!r || r.unresolved.length === 0) return null;
  // A suggestion can only be applied while the rules it edits are still there.
  const usable = (ops?: Op[]) => ops?.every((o) => !("ruleId" in o) || w.draft.rules.some((x) => x.id === o.ruleId));
  return (
    <ul className="questions">
      {r.unresolved.map((q, i) => {
        const ruling = r.rulings[i];
        return (
          <li key={i} className={ruling ? "settled" : ""}>
            <p><q>{q.quote}</q></p>
            <p className="hint">{ruling ? t.settled[ruling] : <>{t.doubt[q.doubt]}{q.words && `: ${q.words.join(t.sep)}`}</>}</p>
            <div className="answers">
              {ruling ? <button type="button" className="link" onClick={() => w.settle(i)}>{t.undo}</button> : (
                <>
                  {q.suggestion && usable(q.suggestion) && <button type="button" className="link" onClick={() => { w.act(...q.suggestion!); w.settle(i, "handled_in_policy"); }}>{t.useSuggestion}</button>}
                  {(["not_a_rule", "handled_in_policy"] as const).map((x) => <button key={x} type="button" className="link" onClick={() => w.settle(i, x)}>{t.ruling[x]}</button>)}
                </>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Rules an automated reader proposed. A person reads the sentence beside the rule and confirms each one. */
export function Proposals({ w }: { w: Workbench }) {
  const { t, reading: r, base } = w;
  if (!r || r.ops.length === 0) return null;
  const say = (op: Op): string => {
    const rule = "ruleId" in op ? base.rules.find((x) => x.id === op.ruleId) : undefined;
    const role = t.role[op.type === "add_rule" ? op.role : rule?.role ?? ""] ?? "";
    const scope = op.type === "add_rule" ? op : rule;
    const where = [...(scope?.branches ?? []).map((b) => t.branch[b]), ...(scope?.categories ?? []).map((c) => t.category[c])].filter(Boolean).join(t.sep);
    const what = op.type === "set_threshold" || op.type === "add_rule" ? `${t.signs} ${num(op.above)} ${t.sar}` : op.type === "set_reach" ? `${t.within}: ${t.reach[op.reach]}` : op.type === "remove_rule" ? t.remove : op.type === "set_branches" ? (op.branches.length ? op.branches : COMPANY.branches.map((b) => b.id)).map((b) => t.branch[b]).join(t.sep) : "";
    return [role, what, where && `(${where})`].filter(Boolean).join(" ");
  };
  return (
    <ul className="questions">
      {r.ops.map((o, i) => {
        const done = r.confirmedOps.includes(i);
        return (
          <li key={i} className={done ? "settled" : ""}>
            <p><q>{o.quote}</q></p>
            <p className="hint">{say(o.op)}</p>
            <div className="answers">
              <button type="button" className="link" onClick={() => w.confirmOp(i, !done)}>{done ? t.undo : t.confirmRule}</button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
