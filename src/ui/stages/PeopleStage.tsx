import { grantsFor } from "../../engine";
import { edition } from "../../edition";
import { deputyOps, HISTORY, type Workbench } from "../useWorkbench";

export function PeopleStage({ w }: { w: Workbench }) {
  const { t } = w;
  const missing = deputyOps(w.absences, w.ctx);
  const peak = Math.max(1, ...w.impact.load.flatMap((l) => [l.before, l.after]));
  const people = [...new Set([...w.impact.load.map((l) => l.personId), ...w.absences.map((a) => a.personId)])];
  return (
    <>
      <div className="ask">
        <h1>{t.peopleAsk}</h1>
        <p>{t.peopleDo}{w.impact.blocked > 0 && <> <span className="warn">{t.loadCaveat(w.impact.blocked)}</span></>}</p>
        {missing.length > 0
          ? <button type="button" className="outline" onClick={() => w.act(...missing)}>{t.nameAll}</button>
          : w.absences.every((a) => a.covered) && <p className="good">{t.allCovered}</p>}
        <p className="hint">{t.grantHint}</p>
      </div>
      <div className="roster-head" aria-hidden="true">
        <span />
        <span className="legend"><span className="was">{t.before}</span><span className="now">{t.after}</span></span>
        <span>{t.ifAway}</span><span>{t.deputy}</span>
      </div>
      <ul className="roster">
        {people.map((id) => {
          const l = w.impact.load.find((x) => x.personId === id) ?? { before: 0, after: 0 };
          const a = w.absences.find((x) => x.personId === id);
          return (
            <li key={id} className={w.away === id ? "away" : ""}>
              <h2>{t.person(id)}</h2>
              <div className="work">
                <span className="bars" aria-hidden="true">
                  <i className="was" style={{ width: `${(l.before / peak) * 100}%` }} />
                  <i className={l.after > l.before ? "now up" : "now"} style={{ width: `${(l.after / peak) * 100}%` }} />
                </span>
                <span className="figure" title={t.signaturesYear}><bdi dir="ltr">{l.before === l.after ? <b>{l.after}</b> : <>{l.before} → <b>{l.after}</b></>}</bdi></span>
              </div>
              <div className="gone">
                <span className={!a || a.covered ? "good" : "warn"}>{!a || a.covered ? t.isCovered : t.stopsCount(a.stopped)}</span>
                {a && <button type="button" className="link" aria-pressed={w.away === id} aria-label={`${t.sendAway}: ${t.person(id)}`} onClick={() => w.setAway(w.away === id ? null : id)}>{w.away === id ? t.comeBack : t.sendAway}</button>}
              </div>
              <div className="deputy">
                {a && (
                  <select aria-label={`${t.deputy}: ${t.person(id)}`} value={a.deputyId ?? ""} onChange={(e) => w.act({ type: "set_delegations", from: [id], delegations: grantsFor(id, e.target.value, w.ctx) })}>
                    <option value="" disabled>{a.suitable.length ? t.pickDeputy : t.noDeputy}</option>
                    {a.deputyId && !a.suitable.includes(a.deputyId) && <option value={a.deputyId}>{t.person(a.deputyId)}</option>}
                    {a.suitable.map((d) => <option key={d} value={d}>{t.person(d)}</option>)}
                  </select>
                )}
                {a?.deputyId && !a.covered && <small className="warn">{t.deputyBroken}</small>}
              </div>
            </li>
          );
        })}
      </ul>
      <details className="aside">
        <summary>{t.jointTitle(w.joint.stops.length)}</summary>
        <p>{w.joint.stops.length ? t.jointSome(w.joint.stops.length, w.joint.tested) : t.jointNone(w.joint.tested)}{!w.joint.complete && <> <b>{t.jointPartial}</b></>}</p>
        <ul className="splits pairs">
          {w.joint.stops.map((j) => <li key={j.people.join()}><span>{j.people.map(t.person).join(t.and)}</span><span className="figure">{j.stopped ? t.stopsCount(j.stopped) : t.neverSeen}</span></li>)}
        </ul>
      </details>
      {edition.WorkloadPanel && <details className="aside"><summary>{t.moreTools}</summary><edition.WorkloadPanel base={w.base} draft={w.draft} ctx={w.ctx} history={HISTORY.history} lang={w.lang} act={w.act} /></details>}
    </>
  );
}
