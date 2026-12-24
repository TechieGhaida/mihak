import { COMPANY, CONTROLS, isVerified, type Reliance } from "../../engine";
import { Chain } from "../Chain";
import { num } from "../text";
import type { Workbench } from "../useWorkbench";

export function ProblemsStage({ w }: { w: Workbench }) {
  const { t } = w;
  const names = (list: Reliance[], branch: string, role?: string) => list.filter((x) => x.branch === branch && x.role === role).map((x) => t.signsFor(t.person(x.personId), t.branch[x.branch]!)).join(t.sep);
  /** The authority this card is about first, then how many more the repair would need. */
  const needs = (list: Reliance[], branch: string, role?: string) => {
    const here = list.filter((x) => x.branch === branch && x.role === role);
    const rest = list.length - here.length;
    return here.length ? names(list, branch, role) + (rest ? `${t.sep}+${rest}` : "") : list.map((x) => t.signsFor(t.person(x.personId), t.branch[x.branch]!)).join(t.sep);
  };
  const { issues, domain } = w.checked;
  return (
    <>
      <div className="ask">
        <h1>{issues.length ? t.notJudged : w.findings.length ? t.problemsAsk : t.nothingBreaks}</h1>
        {issues.length ? <ul className="warn">{issues.map((i) => <li key={i.code + i.where}><code dir="ltr">{i.where}: {i.code}</code></li>)}</ul>
          : <p>{w.findings.length ? t.problemsDo : t.problemsNone} {t.proof(domain.cells)}.</p>}
      </div>
      <ol className="cases">
        {w.findings.map((f) => {
          const [title, detail] = t.finding(f);
          const all = w.repairs.get(f.key)!;
          const repairs = all.filter(isVerified);
          const unproven = all.filter((r) => !isVerified(r));
          const hits = w.hits.get(f.key)!;
          const control = f.controlId && CONTROLS.controls.find((c) => c.id === f.controlId);
          return (
            <li key={f.key} className={f.isNew ? "case" : "case old"}>
              <div className="case-head">
                <h2>{t.branch[f.branch]}</h2>
                <p>{t.dimension[f.dimension]}{t.sep}{hits ? (f.kind === "dead_end" || f.dimension !== "feasibility" ? t.touches(hits) : t.stopsCount(hits)) : t.neverSeen}{!f.isNew && <>{t.sep}{t.isOld}</>}</p>
              </div>
              <Chain f={f} policy={w.draft} ctx={w.ctx} t={t} />
              <div className="case-foot">
                <div>
                  <h3>{title}</h3><p>{detail}</p>
                  {control && <p><bdi dir="ltr">{control.id}</bdi>{t.sep}{control.title[w.lang]}</p>}
                  <p>{f.bands.map(([lo, hi]) => t.range(lo, hi)).join(t.sep)}</p>
                </div>
                <div className="fixes">
                  {all.length === 0 && <p>{t.noFix}</p>}
                  {repairs.map((r, i) => (
                    <button key={r.id + (r.role ?? "")} type="button" className={i ? "outline" : "ink"} onClick={() => w.act(...r.ops)}>
                      {t.repair(r)}{r.alsoFixes > 0 && <small>{t.alsoFixes(r.alsoFixes)}</small>}
                    </button>
                  ))}
                  {repairs.filter((r) => names(r.relies, f.branch, f.role)).slice(0, 1).map((r) => <p key={r.id} className="hint">{t.relies(names(r.relies, f.branch, f.role))}</p>)}
                  {unproven.map((r) => <p key={r.id + (r.role ?? "")} className="warn">{t.repair(r)}. {t.needsTitle} {needs(r.needs, f.branch, f.role)}</p>)}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      <details className="aside">
        <summary>{t.coverageTitle}</summary>
        <p>{t.coverage(domain)}</p>
        <p>{t.notCovered}</p>
      </details>
      {COMPANY.focusRole && <details className="aside">
        <summary>{t.splitTitle} ({w.splits.length})</summary>
        {w.splits.length === 0 ? <p>{t.noSplits}</p> : (
          <>
            <p>{t.splitHint(w.splits[0]!.threshold)}{w.edited && <> <b>{t.caught(w.splits.filter((g) => g.caughtByDraft).length, w.splits.length)}.</b></>}</p>
            <ul className="splits">
              {w.splits.map((g) => (
                <li key={g.requests[0]!.id}>
                  <span>{t.person(g.requests[0]!.requesterId)}</span>
                  <span className="parts" aria-hidden="true">{g.requests.map((r) => <i key={r.id} style={{ flexGrow: r.amount }} />)}</span>
                  <span className="figure"><bdi dir="ltr">{g.requests.map((r) => num(r.amount)).join(" + ")} = <b>{num(g.total)}</b></bdi></span>
                </li>
              ))}
            </ul>
          </>
        )}
      </details>}
    </>
  );
}
