import type { Transition } from "../../engine";
import { num } from "../text";
import type { Workbench } from "../useWorkbench";

export function OpenStage({ w }: { w: Workbench }) {
  const { t } = w;
  const affected = w.edited ? w.plan.filter((p) => !p.same) : [];
  const rest = w.plan.filter((p) => !affected.includes(p));
  const facts = (p: Transition) => (
    <>
      <h3>{t.person(p.request.requesterId)}</h3>
      <p><bdi dir="ltr">{p.request.id}</bdi>{t.sep}{t.category[p.request.category]}</p>
    </>
  );
  return (
    <>
      <div className="ask">
        <h1>{t.openAsk}</h1>
        <p>{affected.length ? t.openHint : t.noneAffected}</p>
      </div>
      <ul className="tickets">
        {affected.map((p) => {
          const choice = w.decision(p);
          const left = choice === "move" ? p.remainingIfMoved : p.remainingIfKept;
          return (
            <li key={p.request.id}>
              <div>{facts(p)}</div>
              <strong className="figure">{num(p.request.amount)} <small>{t.sar}</small></strong>
              <p><span className="hint">{t.remaining}</span><br />{left.length ? left.map((r) => t.role[r]).join(t.sep) : t.done}</p>
              {p.moveBlocked ? <span className="warn">{t.cantMove}</span> : (
                <div className="choice" role="group" aria-label={p.request.id}>
                  {(["keep", "move"] as const).map((m) => (
                    <button key={m} type="button" aria-pressed={choice === m} onClick={() => w.setMove(p.request.id, m)}>{t[m]} <small>{t.version(m === "keep" ? p.request.policyVersion : w.base.version + 1)}</small></button>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <details className="aside" open={affected.length === 0}>
        <summary>{t.unaffectedOpen(rest.length)}</summary>
        <ul className="tickets quiet-list">
          {rest.map((p) => (
            <li key={p.request.id}>
              <div>{facts(p)}</div>
              <strong className="figure">{num(p.request.amount)} <small>{t.sar}</small></strong>
              <p><span className="hint">{t.remaining}</span><br />{p.remainingIfKept.map((r) => t.role[r]).join(t.sep) || t.done}</p>
              <span className="hint">{t.version(p.request.policyVersion)}</span>
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}
