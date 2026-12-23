import { Chain } from "../Chain";
import { num } from "../text";
import type { Workbench } from "../useWorkbench";

export function ProblemsStage({ w }: { w: Workbench }) {
  const { t } = w;
  return (
    <>
      <div className="ask">
        <h1>{w.findings.length ? t.problemsAsk : t.nothingBreaks}</h1>
        <p>{w.findings.length ? t.problemsDo : t.problemsNone} {t.proof(w.cellCount)}.</p>
      </div>
      <ol className="cases">
        {w.findings.map((f) => {
          const [title, detail] = t.finding(f);
          const repairs = w.repairs.get(f.key)!;
          const hits = w.hits.get(f.key)!;
          return (
            <li key={f.key} className={f.isNew ? "case" : "case old"}>
              <div className="case-head">
                <h2>{t.branch[f.branch]}</h2>
                <p>{hits ? t.stopsCount(hits) : t.neverSeen}{!f.isNew && <>{t.sep}{t.isOld}</>}</p>
              </div>
              <Chain f={f} policy={w.draft} t={t} />
              <div className="case-foot">
                <div><h3>{title}</h3><p>{detail}</p><p>{t.range(f.lo, f.hi)}</p></div>
                <div className="fixes">
                  {repairs.length === 0 && <p>{t.noFix}</p>}
                  {repairs.map((r, i) => (
                    <button key={r.id} type="button" className={i ? "outline" : "ink"} onClick={() => w.act(...r.ops)}>
                      {t.repair[r.id]}{r.alsoFixes > 0 && <small>{t.alsoFixes(r.alsoFixes)}</small>}
                    </button>
                  ))}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      <details className="aside">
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
      </details>
    </>
  );
}
