import type { Role, Transition } from "../../engine";
import { num } from "../text";
import type { Workbench } from "../useWorkbench";

export function OpenStage({ w }: { w: Workbench }) {
  const { t } = w;
  const needsLook = (p: Transition) => p.class === "unknown" || p.class === "blocked" || (w.edited && p.class !== "unaffected");
  const affected = w.plan.filter(needsLook);
  const rest = w.plan.filter((p) => !needsLook(p));
  const list = (roles: Role[]) => roles.map((r) => t.role[r]).join(t.sep) || t.done;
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
          const side = choice === "move" ? p.moved : p.kept;
          const note = p.class === "unknown" ? `${t.unknownHistory}: ${t.historyFault[p.fault!]}`
            : p.class === "blocked" ? t.cantEither
            : !p.allowed.includes("move") ? t.cantMove
            : !p.allowed.includes("keep") ? t.cantKeep
            : p.class === "reapprove" ? t.mustRedo(list(p.moved!.redo)) : null;
          return (
            <li key={p.request.id}>
              <div>{facts(p)}</div>
              <strong className="figure">{num(p.request.amount)} <small>{t.sar}</small></strong>
              <p>{side && <><span className="hint">{t.remaining}</span><br />{list(side.remaining)}</>}</p>
              <div>
                {p.allowed.length > 1 && (
                  <div className="choice" role="group" aria-label={p.request.id}>
                    {(["keep", "move"] as const).map((m) => (
                      <button key={m} type="button" aria-pressed={choice === m} onClick={() => w.setMove(p.request.id, m)}>{t[m]} <small>{t.version(m === "keep" ? p.request.policyVersion : w.base.version + 1)}</small></button>
                    ))}
                  </div>
                )}
                {note && <span className="warn">{note}</span>}
              </div>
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
              <p><span className="hint">{t.remaining}</span><br />{list(p.kept?.remaining ?? [])}</p>
              <span className="hint">{t.version(p.request.policyVersion)}</span>
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}
