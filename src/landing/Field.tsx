import { useEffect, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { COMPANY } from "../engine";
import { num, type Text } from "../ui/text";
import type { FieldCopy } from "./copy";
import { requesters, type Case, type Outcome } from "./model";

const range = ([lo, hi]: [number, number], c: FieldCopy) => (hi === Infinity ? c.above(num(lo)) : lo === 0 ? c.upTo(num(hi)) : c.between(num(lo), num(hi)));

/**
 * Every distinct case, one O each. A block is a person who can ask, a column a
 * kind of purchase, a row a range of amounts. Pointing at one reads out its route.
 */
export function Field({ outcome, t, c, still = false }: { outcome: Outcome; t: Text; c: FieldCopy; still?: boolean }) {
  const { cases, bands } = outcome;
  const cols = COMPANY.categories.length;
  const at = (person: number, category: number, band: number) =>
    cases.find((x) => x.cell.requester.id === requesters[person]!.id && x.cell.category === COMPANY.categories[category]!.id && x.cell.lo === bands[band]![0])!;
  const [spot, setSpot] = useState<[number, number, number] | null>(null);
  useEffect(() => setSpot(null), [bands.length]);
  const firstStuck = cases.find((x) => x.tone === "stuck") ?? cases.find((x) => x.tone === "breaks") ?? cases[0]!;
  const chosen = spot ? at(...spot) : firstStuck;

  const onMove = (e: PointerEvent) => {
    const s = (e.target as HTMLElement).dataset.at;
    if (s) setSpot(s.split(",").map(Number) as [number, number, number]);
  };
  const onKey = (e: KeyboardEvent) => {
    const step = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!step) return;
    e.preventDefault();
    const [p, k, b] = spot ?? [0, 0, 0];
    const rtl = document.documentElement.dir === "rtl" ? -1 : 1;
    const x = Math.min(requesters.length * cols - 1, Math.max(0, p * cols + k + step[0]! * rtl));
    setSpot([Math.floor(x / cols), x % cols, Math.min(bands.length - 1, Math.max(0, b + step[1]!))]);
  };
  const tally = (tone: Case["tone"]) => cases.filter((x) => x.tone === tone).length;
  return (
    <figure className="field">
      <div className="field-body" role="group" tabIndex={still ? undefined : 0} aria-label={c.describe(cases.length, tally("stuck"), tally("breaks"))} onPointerOver={still ? undefined : onMove} onPointerDown={still ? undefined : onMove} onKeyDown={still ? undefined : onKey}>
        <ol className="field-axis" aria-hidden="true">{bands.map((b) => <li key={b[0]}>{range(b, c)}</li>)}</ol>
        {requesters.map((person, p) => (
          <div key={person.id} className="block" style={{ "--col": p + 2 } as CSSProperties} aria-hidden="true">
            <div className="block-os" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
              {bands.flatMap((_, b) => COMPANY.categories.map((k, i) => {
                const x = at(p, i, b);
                return <i key={`${b}-${k.id}-${x.tone}`} data-at={`${p},${i},${b}`} className={`o ${x.tone}${!still && x === chosen ? " spot" : ""}`} style={{ "--d": `${(p * cols + i + b * 2) * 14}ms` } as CSSProperties} />;
              }))}
            </div>
            <p><b>{t.branch[person.branch]}</b> {person.label?.[c.lang]?.split(/[,،]/)[0]}</p>
          </div>
        ))}
      </div>
      {!still && <figcaption aria-live="polite">
        <span>{c.asks(t.person(chosen.facts.requesterId), t.category[chosen.facts.category]!.replace(/^[A-Z](?=[a-z])/, (x) => x.toLowerCase()), range([chosen.cell.lo, chosen.cell.hi], c))}</span>
        <Route x={chosen} t={t} c={c} />
      </figcaption>}
    </figure>
  );
}

function Route({ x, t, c }: { x: Case; t: Text; c: FieldCopy }) {
  const f = x.result.feasibility;
  const stop = f.status === "blocked" || f.status === "can_dead_end" ? f : null;
  const end = stop && stop.role ? x.result.steps.findIndex((s) => s.role === stop.role) : -1;
  return (
    <ol className="route">
      {x.result.steps.map((s, i) => (
        <li key={s.role} className={i === end ? "bad" : end >= 0 && i > end ? "off" : ""}>
          <b>{t.role[s.role]}</b> {i === end ? c.why[(stop as { kind?: string }).kind ?? ""] ?? c.why.dead_end : i < end || end < 0 ? (s.personId ? t.person(s.personId).split(/[,،]/).at(-1)!.trim() : "") : ""}
        </li>
      ))}
      <li className={stop ? "bad last" : x.tone === "breaks" ? "bad last" : "last"}>{stop ? c.never : x.tone === "breaks" ? c.breaks(x.result.violations.map((v) => v.controlId).join(", ")) : c.finishes}</li>
    </ol>
  );
}
