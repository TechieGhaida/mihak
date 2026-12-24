import { useEffect, useState } from "react";
import { BASE_POLICY, CONTROLS, fingerprint, type GateItem, type RefusalCode, type Rule } from "../../engine";
import { Questions } from "../Questions";
import { num } from "../text";
import { APPROVERS, AUTHOR, type Workbench } from "../useWorkbench";

export function ReleaseStage({ w }: { w: Workbench }) {
  const { t, base, draft } = w;
  const [picked, setPicked] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<RefusalCode | null>(null);
  const [print, setPrint] = useState("");
  const allowed = APPROVERS.filter((id) => !w.approverFault(id));
  const approver = picked && allowed.includes(picked) ? picked : (allowed[0] ?? "");
  useEffect(() => {
    let live = true;
    setRefusal(null);
    void fingerprint(w.input).then((x) => live && setPrint(x));
    return () => { live = false; };
  }, [w.input]);
  const [note, setNote] = useState("");
  const moving = w.edited ? w.plan.filter((p) => p.class !== "unaffected" && w.decision(p) === "move").length : 0;
  const giving = (p: typeof draft) => new Set((p.delegations ?? []).map((d) => `${d.delegator}>${d.delegate}`));
  const had = giving(base);
  const named = [...giving(draft)].filter((x) => !had.has(x)).length;
  const blocked = w.readiness === "blocked";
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
        <p className={blocked ? "warn" : ""}>{t.readiness[w.readiness]}</p>
      </div>
      <div className="release">
        {w.edited && (
          <form className="sheet" onSubmit={(e) => { e.preventDefault(); void w.release(approver, note).then((x) => { setRefusal(x); if (!x) setNote(""); }); }}>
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
            <Gate w={w} />
            <p className="hint">{t.checkMoves}: {moving}</p>
            <div className="sign">
              <p><span className="hint">{t.author}</span><br />{t.person(AUTHOR)}</p>
              <label><span className="hint">{t.approver}</span>
                <select value={approver} onChange={(e) => setPicked(e.target.value)}>
                  {APPROVERS.map((id) => <option key={id} value={id} disabled={!!w.approverFault(id)}>{t.person(id)}</option>)}
                </select>
              </label>
              <label className="wide"><span className="hint">{t.note}</span><input value={note} onChange={(e) => setNote(e.target.value)} /></label>
            </div>
            {APPROVERS.filter((id) => w.approverFault(id) === "approver_is_deputy").map((id) => <p key={id} className="hint">{t.person(id)}: {t.refusal.approver_is_deputy}</p>)}
            <button type="submit" className="ink" disabled={w.checking || w.readiness !== "ready" || !approver}>{w.checking ? t.checking : t.release(base.version + 1)}</button>
            {refusal && <p className="warn" role="alert">{t.refusal[refusal]}</p>}
            <p className="hint">{t.evidence} <code dir="ltr">{print.slice(0, 12)}</code>. {t.evidenceHint}</p>
          </form>
        )}
        <section className="history">
          <h2>{t.history}</h2>
          {w.ledger.length > 0 && <p className={w.tampered < 0 ? "good" : "warn"}>{w.tampered < 0 ? t.intact : t.tampered}</p>}
          <ol>
            {[...w.ledger].reverse().map((r) => (
              <li key={r.hash}>
                <h3>{t.version(r.policy.version)} <code dir="ltr">{r.hash.slice(0, 10)}</code></h3>
                <p>{r.note && <>{r.note}<br /></>}{t.approver}: {t.person(r.approverId)}{r.accepted.length > 0 && <><br />{t.accepted}: {r.accepted.map((id) => t.gate[id]).join(t.sep)}</>}<br />{t.evidence} <code dir="ltr">{r.evidence.fingerprint.slice(0, 12)}</code></p>
                {r.policy.version !== base.version && <button type="button" className="link" onClick={() => w.restore(r.policy)}>{t.restore}</button>}
              </li>
            ))}
            <li>
              <h3>{t.version(1)}</h3><p>{t.original}</p>
              {base.version !== 1 && <button type="button" className="link" onClick={() => w.restore(BASE_POLICY)}>{t.restore}</button>}
            </li>
          </ol>
        </section>
      </div>
    </>
  );
}

const GROUPS: GateItem["dimension"][] = ["feasibility", "compliance", "resilience", "unknown"];

/** One line per check, grouped by the question it answers. There is no overall score. */
function Gate({ w }: { w: Workbench }) {
  const { t } = w;
  return (
    <div className="gate">
      {GROUPS.map((group) => (
        <section key={group}>
          <h3>{t.gateGroup[group]}</h3>
          <ul>
            {w.gate.filter((g) => g.dimension === group).map((g) => (
              <li key={g.id} className={g.state}>
                <span>{t.gate[g.id]}{g.state !== "pass" && g.controls && <small>{g.controls.map((id) => CONTROLS.controls.find((c) => c.id === id)?.title[w.lang]).join(t.sep)}</small>}</span>
                <b className="figure">{g.count}</b>
                {g.state === "accept" ? (
                  <label className="check"><input type="checkbox" checked={w.accepted.includes(g.id)} onChange={(e) => w.accept(g.id, e.target.checked)} />{t.accept}</label>
                ) : <em>{t.gateState[g.state]}</em>}
                {g.id === "memo" && <Questions w={w} />}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
