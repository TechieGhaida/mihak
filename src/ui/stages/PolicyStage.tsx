import { useState, type ReactNode } from "react";
import { COMPANY, CONTROLS, type Role } from "../../engine";
import { edition } from "../../edition";
import { Proposals, Questions } from "../Questions";
import { Stone } from "../Stone";
import { num } from "../text";
import type { Workbench } from "../useWorkbench";
import type { Go } from "../App";

export function PolicyStage({ w, go, onTour }: { w: Workbench; go: Go; onTour: (() => void) | null }) {
  const { t } = w;
  const [rulesOpen, setRulesOpen] = useState(false);
  const { issues, domain } = w.checked;
  const bad = w.away ? w.shown.blocked > 0 : w.fresh > 0 || issues.length > 0 || w.checked.compliance === "unknown";
  const controlsHit = [...new Set(w.findings.flatMap((f) => (f.isNew && f.controlId ? [f.controlId] : [])))].map((id) => CONTROLS.controls.find((c) => c.id === id)!.title[w.lang]!);
  return (
    <div className="policy">
      <div className="opening">
        <h1>{t.policyAsk}</h1>
        <p>{t.policyDo}</p>
        {onTour && <button type="button" className="link" onClick={onTour}>{t.tourStart}</button>}
      </div>
      <div className="bench">
        <Memo w={w} onRules={() => setRulesOpen(true)} />
        <div className="slab">
          <ul className="legend">
            {(["same", "changed", "stuck", "unsafe"] as const).map((k) => <li key={k} className={k}>{t.legend[k]}</li>)}
          </ul>
          <Stone rows={w.shown.rows} base={w.base} draft={w.draft} t={t} lang={w.lang} onThreshold={(ruleId, above) => w.act({ type: "set_threshold", ruleId, above })} />
        </div>
      </div>
      <div className={bad ? "outcome bad" : "outcome"} aria-live="polite">
        {w.away ? (
          <>
            {w.shown.blocked > 0 && <strong>{w.shown.blocked}</strong>}
            <div><h2>{t.awayRuling(w.shown.blocked)}</h2><p>{t.awayNow(t.person(w.away))}</p></div>
            <button type="button" className="gold" onClick={() => w.setAway(null)}>{t.comeBack}</button>
          </>
        ) : issues.length > 0 ? (
          <>
            <div><h2>{t.notJudged}</h2><p>{t.gate.inputs}</p></div>
            <button type="button" className="gold" onClick={() => go("problems")}>{t.seeProblems}</button>
          </>
        ) : w.fresh > 0 ? (
          <>
            {(w.impact.blocked > 0 || w.impact.violating === 0) && <><strong>{w.impact.blocked || w.fresh}</strong>
            <div><h2>{w.impact.blocked ? t.neverFinish : t.problems(w.fresh)}</h2><p>{t.because(w.fresh, domain.cells)}</p></div></>}
            {w.impact.violating > 0 && <><strong>{w.impact.violating}</strong><div><h2>{t.breaksControl}</h2><p>{controlsHit.join(t.sep)}</p></div></>}
            <button type="button" className="gold" onClick={() => go("problems")}>{t.seeProblems}</button>
          </>
        ) : w.checked.compliance === "unknown" ? (
          <>
            <div><h2>{t.notJudged}</h2><p>{t.gate.authority}</p></div>
            <button type="button" className="gold" onClick={() => go("problems")}>{t.seeProblems}</button>
          </>
        ) : w.edited ? (
          <>
            <div><h2>{t.safe}</h2><p>{t.safeDetail(w.impact.changed, `${w.impact.addedDays > 0 ? "+" : ""}${w.impact.addedDays.toFixed(1)}`)}{w.impact.approverChanged > 0 && <> {t.approverOnly(w.impact.approverChanged)}</>}</p></div>
            <button type="button" className="gold" onClick={() => go("people")}>{t.seePeople}</button>
          </>
        ) : (
          <div><h2>{w.findings.length ? t.oldProblems : t.clean}</h2><p>{t.stoneTitle(w.impact.rows.length)}. {t.stoneMeaning}</p></div>
        )}
      </div>
      {rulesOpen && <RuleDrawer w={w} onClose={() => setRulesOpen(false)} />}
    </div>
  );
}

const squash = (s: string) => s.replace(/\s+/g, " ").trim();

/** The memo itself, with the words that became rules marked where they stand. */
function marked(memo: string, applied: string[], open: string[]): ReactNode[] {
  const text = squash(memo);
  const spans = [...applied.map((q) => ({ q, kind: "applied" })), ...open.map((q) => ({ q, kind: "open" }))]
    .map((s) => ({ ...s, at: text.indexOf(squash(s.q)), end: text.indexOf(squash(s.q)) + squash(s.q).length }))
    .filter((s) => s.at >= 0)
    .sort((a, b) => a.at - b.at);
  const out: ReactNode[] = [];
  let i = 0;
  for (const s of spans) {
    if (s.at < i) continue;
    out.push(text.slice(i, s.at), <mark key={s.at} className={s.kind}>{text.slice(s.at, s.end)}</mark>);
    i = s.end;
  }
  out.push(text.slice(i));
  return out;
}

function Memo({ w, onRules }: { w: Workbench; onRules: () => void }) {
  const { t, reading: r } = w;
  return (
    <section className="memo">
      <h2><label htmlFor="memo">{t.memoTitle}</label></h2>
      {r && !w.editing ? (
        <>
          <p className="memo-text">{marked(r.memo, [...r.ops.map((o) => o.quote), ...r.confirmed], r.unresolved.map((u) => u.quote))}</p>
          <ul className="marks">
            {r.ops.length > 0 && <li><mark className="applied">{t.markApplied}</mark></li>}
            {r.unresolved.length > 0 && <li><mark className="open">{t.markOpen}</mark></li>}
          </ul>
          {r.ops.length === 0 && <p>{t.nothing}</p>}
          {r.by === "remote" && <Proposals w={w} />}
          <Questions w={w} />
          {r.rejected.length > 0 && (
            <div className="dropped"><b>{t.rejected}</b>{r.rejected.map((x, i) => <p key={i}>{x.quote} ({t.rejection[x.reason]})</p>)}</div>
          )}
          <p className="hint">
            {r.by === "remote" ? edition.reader?.label[w.lang] : <>{r.by === "offline" && <>{edition.reader?.offline[w.lang]} </>}{t.builtInReader}</>}
          </p>
          <div className="memo-foot">
            <button type="button" className="link" onClick={() => w.setEditing(true)}>{t.editMemo}</button>
            <button type="button" className="link" onClick={onRules}>{t.editRules}</button>
          </div>
        </>
      ) : (
        <>
          <textarea id="memo" value={w.memoText} onChange={(e) => w.setMemo(e.target.value)} />
          <button type="button" className="ink" disabled={w.busy || !w.memoText.trim()} onClick={() => void w.readMemo()}>{w.busy ? t.reading : t.test}</button>
          <div className="memo-foot">
            {r && <button type="button" className="link" onClick={() => w.setEditing(false)}>{t.cancel}</button>}
            <button type="button" className="link" onClick={onRules}>{t.editRules}</button>
          </div>
        </>
      )}
    </section>
  );
}

function RuleDrawer({ w, onClose }: { w: Workbench; onClose: () => void }) {
  const { t, draft, base, act } = w;
  const [newRole, setNewRole] = useState<Role>(COMPANY.roles[0]!.id);
  return (
    <dialog className="drawer" aria-label={t.policyTitle} onClose={onClose} onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()} ref={(d) => { if (d && !d.open) d.showModal(); }}>
      <div className="drawer-body">
        <div className="drawer-head"><h2>{t.policyTitle}</h2><form method="dialog"><button className="link">{t.close}</button></form></div>
        <ol className="rules">
          {draft.rules.map((r) => {
            const old = base.rules.find((b) => b.id === r.id);
            const narrowed = (r.branches && r.branches.length < COMPANY.branches.length) || (r.categories && r.categories.length < COMPANY.categories.length);
            return (
              <li key={r.id} className={JSON.stringify(old) === JSON.stringify(r) ? "" : "edited"}>
                <p>
                  <b>{t.role[r.role]}</b> {t.signs}{" "}
                  <Amount value={r.above} label={`${t.role[r.role]} ${t.signs}`} onChange={(above) => act({ type: "set_threshold", ruleId: r.id, above })} /> {t.sar}
                </p>
                {narrowed && <p className="hint">{t.only}: {[...(r.branches ?? []).map((b) => t.branch[b]), ...(r.categories ?? []).map((c) => t.category[c])].join(t.sep)}</p>}
                <div className="row">
                  <select aria-label={`${t.within}: ${t.role[r.role]}`} value={r.reach} onChange={(e) => act({ type: "set_reach", ruleId: r.id, reach: e.target.value as "branch" | "company" })}>
                    <option value="branch">{t.reach.branch}</option>
                    <option value="company">{t.reach.company}</option>
                  </select>
                  <button type="button" className="link" aria-label={`${t.remove}: ${t.role[r.role]}`} onClick={() => act({ type: "remove_rule", ruleId: r.id })}>{t.remove}</button>
                </div>
              </li>
            );
          })}
        </ol>
        <div className="row">
          <select aria-label={t.addRule} value={newRole} onChange={(e) => setNewRole(e.target.value as Role)}>
            {COMPANY.roles.map(({ id }) => <option key={id} value={id}>{t.role[id]}</option>)}
          </select>
          <button type="button" className="link" disabled={!COMPANY.people.some((p) => p.roles.includes(newRole))} onClick={() => act({ type: "add_rule", role: newRole, above: 30_000, reach: COMPANY.roles.find((r) => r.id === newRole)!.reach })}>{t.addRule}</button>
        </div>
        <h3>{t.enforcement}</h3>
        {([["requesterCannotApprove", t.noSelf], ["distinctApprovers", t.distinct]] as const).map(([setting, label]) => (
          <label key={setting} className="check">
            <input type="checkbox" checked={draft.enforcement[setting]} onChange={(e) => act({ type: "set_enforcement", setting, value: e.target.checked })} />{label}
          </label>
        ))}
        <p className="hint">{t.enforcementHint}</p>
        <h3>{t.controlsTitle}</h3>
        <p className="hint">{t.controlsHint(CONTROLS.version)}</p>
        <ul className="controls">
          {CONTROLS.controls.map((c) => (
            <li key={c.id}><code dir="ltr">{c.id}</code> <span>{c.title[w.lang]}{c.level === "advisory" && <> ({t.advisory})</>}</span></li>
          ))}
        </ul>
        <button type="button" className="outline" disabled={!w.edited} onClick={w.discard}>{t.discard}</button>
      </div>
    </dialog>
  );
}

/** Commits on blur or Enter so half-typed numbers never reach the engine. */
function Amount({ value, label, onChange }: { value: number; label: string; onChange: (n: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    const n = Number((text ?? "").replace(/[^\d]/g, ""));
    if (text !== null && text.trim() && Number.isFinite(n) && n !== value) onChange(Math.min(n, 10_000_000));
    setText(null);
  };
  return <input className="amount" dir="ltr" inputMode="numeric" aria-label={label} value={text ?? num(value)} onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />;
}
