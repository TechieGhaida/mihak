import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ROLES, type Policy, type Replayed, type Role, type Route } from "../engine";
import { num, type Lang, type Text } from "./text";

const H = 500;
const TOP = 66;
const BOTTOM = 34;
const MIN = 500;
const MAX = 500_000;
const span = Math.log(MAX / MIN);

const yOf = (amount: number) =>
  amount <= MIN ? H - BOTTOM : H - BOTTOM - (Math.log(Math.min(amount, MAX) / MIN) / span) * (H - TOP - BOTTOM);
const step = (a: number) => (a < 10_000 ? 500 : a < 50_000 ? 1_000 : a < 200_000 ? 5_000 : 10_000);
function amountAt(y: number): number {
  if (y > H - BOTTOM - 6) return 0;
  const raw = MIN * Math.exp(((H - BOTTOM - y) / (H - TOP - BOTTOM)) * span);
  return Math.min(MAX, Math.round(raw / step(raw)) * step(raw));
}

/** The first column where the two routes part ways. */
function firstDifference(a: Route, b: Route): Role | undefined {
  const has = (r: Route, role: Role) => r.steps.some((s) => s.role === role);
  return ROLES.find((role) => has(a, role) !== has(b, role)) ?? b.problem?.role;
}

interface Props {
  rows: Replayed[];
  base: Policy;
  draft: Policy;
  t: Text;
  lang: Lang;
  highlight: Set<string> | null;
  onThreshold: (ruleId: string, above: number) => void;
}

export function Stone({ rows, base, draft, t, lang, highlight, onThreshold }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [hovered, setHovered] = useState<Replayed | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(e!.contentRect.width));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);

  const roles = useMemo(
    () => ROLES.filter((r) => [...base.rules, ...draft.rules].some((x) => x.role === r)),
    [base, draft],
  );
  const rtl = lang === "ar";
  const flip = (x: number) => (rtl ? width - x : x);
  const start = width < 560 ? 40 : 60;
  const gap = (width - start - 12) / roles.length;
  const column = (role: Role) => start + gap * (roles.indexOf(role) + 0.5);

  // Handles that share a column and a height are nudged apart so both can be grabbed.
  const handles = useMemo(() => {
    const placed: { role: Role; y: number }[] = [];
    return draft.rules.map((rule) => {
      const siblings = draft.rules.filter((r) => r.role === rule.role);
      const y = yOf(rule.above);
      let labelY = y;
      while (placed.some((p) => p.role === rule.role && Math.abs(p.y - labelY) < 28)) labelY -= 28;
      placed.push({ role: rule.role, y: labelY });
      const shift = (siblings.indexOf(rule) - (siblings.length - 1) / 2) * 12;
      return { rule, y, labelY, shift, old: base.rules.find((r) => r.id === rule.id) };
    });
  }, [draft, base]);

  const drag = (e: PointerEvent, id: string) => {
    if (dragging !== id) return;
    onThreshold(id, amountAt(e.clientY - box.current!.getBoundingClientRect().top));
  };
  const nudge = (e: KeyboardEvent, id: string, above: number) => {
    const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5 }[e.key];
    if (!by) return;
    e.preventDefault();
    onThreshold(id, Math.min(MAX, Math.max(0, above + by * step(by < 0 ? above - 1 : above))));
  };
  const point = (e: PointerEvent) => {
    if (dragging) return;
    const y = e.clientY - box.current!.getBoundingClientRect().top;
    let best: Replayed | null = null;
    let near = 14;
    for (const r of rows) {
      const d = Math.abs(yOf(r.request.amount) - y);
      if (d < near) [near, best] = [d, r];
    }
    setHovered(best);
  };

  const strands = useMemo(
    () =>
      rows.map((row, i) => {
        const y = yOf(row.request.amount);
        const { after, before, changed } = row;
        const stuck = after.outcome === "stuck";
        const end = stuck && after.problem?.role ? column(after.problem.role) : width - 4;
        const from = !changed ? null : after.steps.length === 0 ? start : column(firstDifference(before, after) ?? roles[0]!);
        const tone = after.outcome === "ok" ? "gold" : stuck ? "stuck" : "unsafe";
        const dim = highlight && !highlight.has(row.request.id);
        return (
          <g key={row.request.id} style={{ animationDelay: `${(i * 37) % 700}ms` }} className={dim ? "strand dim" : highlight ? "strand lit" : "strand"}>
            <line className="pale" x1={flip(start)} x2={flip(from ?? end)} y1={y} y2={y} />
            {from !== null && (
              <line className={tone} pathLength={1} x1={flip(stuck ? start : from)} x2={flip(end)} y1={y} y2={y} />
            )}
            {!stuck && after.steps.map((s) => <circle key={s.role} className={changed ? tone : "pale"} cx={flip(column(s.role))} cy={y} r={1.6} />)}
            {stuck && <circle className="stuck end" cx={flip(end)} cy={y} r={2.8} />}
          </g>
        );
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, width, rtl, highlight, roles],
  );

  const arrow = rtl ? " ← " : " → ";
  const h = hovered && rows.find((r) => r.request.id === hovered.request.id);
  return (
    <>
      <div className={dragging ? "stone dragging" : "stone"} ref={box} style={{ height: H }} onPointerMove={point} onPointerLeave={() => setHovered(null)}>
        <svg width={width} height={H} aria-hidden="true">
          {[1_000, 10_000, 100_000].map((a) => (
            <line key={a} className="grid" x1={flip(start)} x2={flip(width)} y1={yOf(a)} y2={yOf(a)} />
          ))}
          {strands}
          {h && <line className="probe" x1={flip(start)} x2={flip(width - 4)} y1={yOf(h.request.amount)} y2={yOf(h.request.amount)} />}
          {handles.map(({ rule, y, shift, old }) => {
            const x = flip(column(rule.role)) + shift;
            const moved = old && old.above !== rule.above;
            return (
              <g key={rule.id}>
                <line className="gate" x1={x} x2={x} y1={TOP - 8} y2={y} />
                {moved && <line className="ghost" x1={x - 26} x2={x + 26} y1={yOf(old.above)} y2={yOf(old.above)} />}
              </g>
            );
          })}
        </svg>
        <span className="axis-name" style={{ insetInlineStart: 12 }}>{t.amountAxis}</span>
        {[1_000, 10_000, 100_000].map((a) => (
          <span key={a} className="tick" style={{ top: yOf(a), insetInlineStart: 10 }}><bdi dir="ltr">{a / 1000}k</bdi></span>
        ))}
        {roles.map((role) => (
          <span key={role} className="column" style={{ insetInlineStart: column(role) - gap / 2, width: gap }}>{t.role[role]}</span>
        ))}
        {handles.map(({ rule, labelY, shift, old }) => (
          <button
            key={rule.id}
            type="button"
            className="handle"
            role="slider"
            aria-orientation="vertical"
            aria-label={`${t.role[rule.role]} ${t.signs}`}
            aria-valuemin={0}
            aria-valuemax={MAX}
            aria-valuenow={rule.above}
            aria-valuetext={`${num(rule.above)} ${t.sar}`}
            style={{ top: labelY, left: flip(column(rule.role)) + shift }}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setDragging(rule.id); setHovered(null); }}
            onPointerMove={(e) => drag(e, rule.id)}
            onPointerUp={() => setDragging(null)}
            onPointerCancel={() => setDragging(null)}
            onKeyDown={(e) => nudge(e, rule.id, rule.above)}
          >
            <b>{num(rule.above)}</b>
            {old && old.above !== rule.above && <small>{t.was} {num(old.above)}</small>}
          </button>
        ))}
      </div>
      <p className="readout">
        {h ? (
          <>
            <b dir="ltr">{h.request.id}</b>
            <span>{t.person(h.request.requesterId)}</span>
            <span>{t.category[h.request.category]}</span>
            <b>{num(h.request.amount)} {t.sar}</b>
            <span>
              {h.after.steps.length === 0 ? t.nobody
                : h.after.outcome === "stuck" ? `${t.stops} ${h.after.problem?.role ? t.role[h.after.problem.role] : ""}`
                : h.after.steps.map((s) => t.role[s.role]).join(arrow)}
            </span>
          </>
        ) : <span>{t.hover}</span>}
      </p>
    </>
  );
}
