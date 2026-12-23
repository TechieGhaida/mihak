import type { Absence, Op } from "../engine";
import type { Text } from "./text";

interface Props {
  rows: Absence[];
  away: string | null;
  t: Text;
  act: (...ops: Op[]) => void;
  onAway: (personId: string | null) => void;
}

export const deputiesFor = (rows: Absence[]) =>
  Object.fromEntries(rows.filter((r) => !r.covered && r.suitable[0]).map((r) => [r.personId, r.suitable[0]!]));

export function AbsencePanel({ rows, away, t, act, onAway }: Props) {
  const missing = deputiesFor(rows);
  const open = rows.filter((r) => !r.covered).length;
  return (
    <section className="absence" id="absence">
      <div className="absence-head">
        <div>
          <h2>{t.awayTitle}</h2>
          <p className="hint">{t.awayHint}</p>
        </div>
        {Object.keys(missing).length > 0 && (
          <button type="button" className="primary" onClick={() => act({ type: "set_deputies", deputies: missing })}>{t.nameAll}</button>
        )}
      </div>
      {rows.length > 0 && open === 0 && <p className="good">{t.allCovered}</p>}
      <ul>
        {rows.map((r) => (
          <li key={r.personId} className={r.covered ? "covered" : ""}>
            <span className="who">{t.person(r.personId)}</span>
            <span className="stops">{r.covered ? t.isCovered : t.stopsCount(r.stopped)}</span>
            <span className="deputy">
              <select
                aria-label={`${t.deputy}: ${t.person(r.personId)}`}
                value={r.deputyId ?? ""}
                onChange={(e) => act({ type: "set_deputies", deputies: { [r.personId]: e.target.value } })}
              >
                <option value="" disabled>{r.suitable.length ? t.pickDeputy : t.noDeputy}</option>
                {r.deputyId && !r.suitable.includes(r.deputyId) && <option value={r.deputyId}>{t.person(r.deputyId)}</option>}
                {r.suitable.map((id) => <option key={id} value={id}>{t.person(id)}</option>)}
              </select>
              {r.deputyId && !r.covered && <small className="warn">{t.deputyBroken}</small>}
            </span>
            <button type="button" className="quiet" aria-pressed={away === r.personId} aria-label={`${t.seeIt}: ${t.person(r.personId)}`} onClick={() => onAway(away === r.personId ? null : r.personId)}>
              {away === r.personId ? t.comeBack : t.seeIt}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
