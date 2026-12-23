import { useState } from "react";
import { BASE_POLICY, type Rule } from "../../engine";
import { num } from "../text";
import { APPROVERS, AUTHOR, type Workbench } from "../useWorkbench";

export function ReleaseStage({ w }: { w: Workbench }) {
  const { t, base, draft } = w;
  const [approver, setApprover] = useState(APPROVERS[0]!);
  const [note, setNote] = useState("");
  const uncovered = w.absences.filter((a) => !a.covered).length;
  const moving = w.edited ? w.plan.filter((p) => !p.same && w.decision(p) === "move").length : 0;
  const named = Object.entries(draft.deputies ?? {}).filter(([k, v]) => base.deputies?.[k] !== v).length;
  const line = (r: Rule, old?: Rule) => (
    <>
      <b>{t.role[r.role]}</b> {t.signs}{" "}
      {old && old.above !== r.above && <><del>{num(old.above)}</del>{" "}</>}
      {old && old.above === r.above ? num(r.above) : <ins>{num(r.above)}</ins>} {t.sar}{t.sep}
      {old && old.reach !== r.reach ? <><del>{t.reach[old.reach]}</del>{" "}<ins>{t.reach[r.reach]}</ins></> : t.reach[r.reach]}
      {r.branches && <>{t.sep}{t.only}: {r.branches.map((b) => t.branch[b]).join(t.sep)}</>}
      {r.categories && <>{t.sep}{t.only}: {r.categories.map((c) => t.category[c]).join(t.sep)}</>}
    </>
  );
  const changed = draft.rules.filter((r) => JSON.stringify(r) !== JSON.stringify(base.rules.find((b) => b.id === r.id)));
  const gone = base.rules.filter((r) => !draft.rules.some((d) => d.id === r.id));
  return (
    <>
      <div className="ask">
        <h1>{t.releaseAsk}</h1>
        <p className={w.fresh ? "warn" : ""}>{!w.edited ? t.noChange : w.fresh ? t.blocked : t.ready}</p>
      </div>
      <div className="release">
        {w.edited && (
          <form className="sheet" onSubmit={(e) => { e.preventDefault(); void w.release(approver, note).then(() => setNote("")); }}>
            <h2>{t.changes}</h2>
            <ul className="diff">
              {changed.map((r) => {
                const old = base.rules.find((b) => b.id === r.id);
                return <li key={r.id}>{!old && <em>{t.added}</em>} {line(r, old)}</li>;
              })}
              {gone.map((r) => <li key={r.id}><em>{t.removed}</em> <del>{t.role[r.role]} {t.signs} {num(r.above)} {t.sar}</del></li>)}
              {named > 0 && <li>{t.deputiesNamed(named)}</li>}
            </ul>
            <h2>{t.checks}</h2>
            <dl className="checks">
              <div className={w.fresh ? "warn" : "good"}><dt>{t.checkProblems}</dt><dd>{w.fresh}</dd></div>
              <div className={uncovered ? "" : "good"}><dt>{t.checkAbsence}</dt><dd>{uncovered}</dd></div>
              <div><dt>{t.checkMoves}</dt><dd>{moving}</dd></div>
            </dl>
            <div className="sign">
              <p><span className="hint">{t.author}</span><br />{t.person(AUTHOR)}</p>
              <label><span className="hint">{t.approver}</span>
                <select value={approver} onChange={(e) => setApprover(e.target.value)}>
                  {APPROVERS.map((id) => <option key={id} value={id} disabled={id === AUTHOR}>{t.person(id)}</option>)}
                </select>
              </label>
              <label className="wide"><span className="hint">{t.note}</span><input value={note} onChange={(e) => setNote(e.target.value)} /></label>
            </div>
            <button type="submit" className="ink" disabled={w.fresh > 0}>{t.release(base.version + 1)}</button>
          </form>
        )}
        <section className="history">
          <h2>{t.history}</h2>
          {w.ledger.length > 0 && <p className={w.tampered < 0 ? "good" : "warn"}>{w.tampered < 0 ? t.intact : t.tampered}</p>}
          <ol>
            {[...w.ledger].reverse().map((r) => (
              <li key={r.hash}>
                <h3>{t.version(r.policy.version)} <code dir="ltr">{r.hash.slice(0, 10)}</code></h3>
                <p>{r.note && <>{r.note}<br /></>}{t.approver}: {t.person(r.approverId)}</p>
                {r.policy.version !== base.version && <button type="button" className="link" onClick={() => w.setDraft(r.policy)}>{t.restore}</button>}
              </li>
            ))}
            <li>
              <h3>{t.version(1)}</h3><p>{t.original}</p>
              {base.version !== 1 && <button type="button" className="link" onClick={() => w.setDraft(BASE_POLICY)}>{t.restore}</button>}
            </li>
          </ol>
        </section>
      </div>
    </>
  );
}
