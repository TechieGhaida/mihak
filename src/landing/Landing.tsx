import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { BRAND } from "../brand";
import { COMPANY } from "../engine";
import { num, TEXT, type Lang } from "../ui/text";
import { COPY, type Copy } from "./copy";
import { Field } from "./Field";
import type { MapHandle } from "./map";
import { broken, cities, LIMITS, LIVE_LIMIT, PLACES, mandatory, outcomeOf, reasons, relies, repaired, requesters, sentence, STARTING_LIMIT, TEMPTING, TOTAL, type Outcome, type Tone } from "./model";
import "./landing.css";

const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

interface Props { lang: Lang; onOpen: () => void; onExample: () => void }

export function Landing({ lang, onOpen, onExample }: Props) {
  const c = COPY[lang];
  const t = TEXT[lang];
  const rule = useRule();
  const root = useRef<HTMLElement>(null);

  // Text rises into place once, the first time it is reached.
  useEffect(() => {
    const seen = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); seen.unobserve(e.target); } }), { rootMargin: "0px 0px -12% 0px" });
    root.current!.querySelectorAll(".rise").forEach((el) => seen.observe(el));
    return () => seen.disconnect();
  }, [lang]);

  return (
    <main className="landing" ref={root}>
      <Hero lang={lang} rule={rule} onOpen={onOpen} onExample={onExample} />
      <Cases lang={lang} rule={rule} />

      <section className="valid">
        <h2 className="rise"><Words text={c.valid.title} /></h2>
        <p className="lead">{c.valid.text}</p>
        <ol className="ways">
          {[...reasons].sort((a, b) => b.stuck - a.stuck).map((r) => (
            <li key={r.branch} className="rise">
              <h3>{t.branch[r.branch]}</h3>
              <Knot kind={r.kind} steps={[t.requester, ...r.steps.map((s) => t.role[s]!)]} at={r.steps.indexOf(r.role) + 1} />
              <p>{c.valid.reason[r.kind] ?? ""}</p>
              <p className="toll"><strong><Tally text={`${r.stuck}`} /></strong> {c.valid.stuck}</p>
            </li>
          ))}
        </ol>
      </section>

      <How c={c} lang={lang} />
      <Gate c={c} lang={lang} />

      <section className="tool">
        <h2 className="rise"><Words text={c.tool.title} /></h2>
        <button type="button" className="shot" onClick={onOpen}><img src={`workspace-${lang}.webp`} alt={c.tool.alt} width={1440} height={900} loading="lazy" /><span>{c.open}</span></button>
        <ol>{c.tool.steps.map(([title, text], i) => <li key={title}><span aria-hidden="true">{i + 1}</span><h3>{title}</h3><p>{text}</p></li>)}</ol>
      </section>

      <section className="versus">
        <h2 className="rise"><Words text={c.versus.title} /></h2>
        <table>
          <thead><tr><th scope="col">{c.versus.erp}</th><th scope="col">{c.versus.us}</th></tr></thead>
          <tbody>{c.versus.rows.map(([a, b]) => <tr key={a}><td>{a}</td><td>{b}</td></tr>)}</tbody>
        </table>
        <p className="lead">{c.versus.note}</p>
      </section>

      <section className="proof" id="proof">
        <h2 className="rise"><Words text={c.proof.title} /></h2>
        <dl>{c.proof.rows.map(([n, what, text]) => <div key={what}><dt><strong><Tally text={n!} /></strong> {what}</dt><dd>{text}</dd></div>)}</dl>
        <p className="lead">{c.proof.note}</p>
        <p className="links">
          <a href={`${BRAND.repo}/blob/main/docs/verification.md`}>{c.proof.links.method}</a>
          <a href={`${BRAND.repo}/blob/main/docs/architecture.md`}>{c.proof.links.architecture}</a>
          <a href={BRAND.repo}>{c.proof.links.source}</a>
        </p>
      </section>

      <section className="limits" id="limits">
        <h2 className="rise"><Words text={c.limits.title} /></h2>
        <ul>{c.limits.now.map((x) => <li key={x}>{x}</li>)}</ul>
        <div><h3>{c.limits.nextTitle}</h3><ul>{c.limits.next.map((x) => <li key={x}>{x}</li>)}</ul>
          <h3>{c.limits.laterTitle}</h3><ul>{c.limits.later.map((x) => <li key={x}>{x}</li>)}</ul></div>
      </section>

      <section className="end">
        <h2 className="rise"><Words text={c.end.title} /></h2>
        <div className="calls">
          <button type="button" className="solid" onClick={onOpen}>{c.open}</button>
          <a className="line" href={`mailto:${BRAND.email}`}>{c.end.contact}</a>
        </div>
        <Wall />
        <div className="maker">
          <p>{c.end.by} <a href={BRAND.portfolio} target="_blank" rel="noopener">{BRAND.owner}</a></p>
          <p className="reach">
            <a href={BRAND.portfolio} target="_blank" rel="noopener">{c.end.portfolio}</a>
            <a href={`mailto:${BRAND.email}`}>{c.end.email}</a>
            <a href={BRAND.linkedin} target="_blank" rel="noopener">LinkedIn</a>
            <a href={BRAND.repo} target="_blank" rel="noopener">{c.end.code}</a>
          </p>
        </div>
        <div className="small"><p>{BRAND.rights[lang]}</p><p>{c.foot}</p></div>
      </section>
    </main>
  );
}

interface Rule { above: number; local: boolean; now: Outcome; set: (above: number) => void; setLocal: (local: boolean) => void }

/** One rule, shared by the headline and the cases below it. It opens on the policy in force, then the memo arrives. */
function useRule(): Rule {
  const [above, setAbove] = useState(calm ? STARTING_LIMIT : LIVE_LIMIT);
  const [local, setLocal] = useState(calm);
  const touched = useRef(calm);
  useEffect(() => {
    if (touched.current) return;
    const id = setTimeout(() => { if (!touched.current) { setLocal(true); setAbove(STARTING_LIMIT); } }, 3400);
    return () => clearTimeout(id);
  }, []);
  const mine = <T,>(f: (x: T) => void) => (x: T) => { touched.current = true; f(x); };
  return { above, local, now: outcomeOf(sentence(above, local ? "branch" : "company")), set: mine(setAbove), setLocal: mine(setLocal) };
}

/** The policy as a sentence. The two coloured words are controls. */
function Sentence({ lang, rule, rise = false }: { lang: Lang; rule: Rule; rise?: boolean }) {
  const c = COPY[lang];
  const grip = useRef<{ x: number; i: number } | null>(null);
  const i = LIMITS.indexOf(rule.above);
  const set = (n: number) => { const next = LIMITS[Math.min(LIMITS.length - 1, Math.max(0, n))]!; if (next !== rule.above) rule.set(next); };
  const down = (e: PointerEvent) => { e.currentTarget.setPointerCapture(e.pointerId); grip.current = { x: e.clientX, i }; };
  const move = (e: PointerEvent) => { if (grip.current) set(grip.current.i + Math.round((e.clientX - grip.current.x) / 28)); };
  const up = () => { grip.current = null; };
  const key = (e: KeyboardEvent) => {
    const to = { ArrowUp: i + 1, ArrowRight: i + 1, ArrowDown: i - 1, ArrowLeft: i - 1, Home: 0, End: LIMITS.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); set(to); }
  };
  let n = 0;
  const word = (text: ReactNode, k: string) => (rise ? <span key={k} className="up" style={{ "--n": n++ } as CSSProperties}><span>{text}</span></span> : <span key={k}>{text}</span>);
  const words = (text: string) => text.split(" ").flatMap((w, k) => [word(w, `${text}${k}`), " "]);
  return (
    <div className="sentence">
      {words(c.sentence.a)}
      {word(<button type="button" className="scope" aria-pressed={rule.local} aria-label={`${c.sentence.scope}: ${c.scopeLabel}`} title={rule.local ? undefined : c.scopeOff} onClick={() => rule.setLocal(!rule.local)}>{c.sentence.scope}</button>, "scope")}{" "}
      {words(c.sentence.b)}
      <span className="nowrap">{word(<><span className="amount-word" role="slider" tabIndex={0} aria-label={c.amountLabel} aria-valuemin={LIMITS[0]} aria-valuemax={LIMITS.at(-1)} aria-valuenow={rule.above} aria-valuetext={num(rule.above)} dir="ltr"
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}><Count to={rule.above} /></span>{lang === "ar" ? " " : ""}{c.sentence.end}</>, "amount")}</span>
    </div>
  );
}

function Verdict({ c, now }: { c: Copy; now: Outcome }) {
  const stuck = now.stuck > 0, breaks = now.breaking > 0;
  const lines: [string, string, string][] = [
    ...(stuck ? [["stuck", ...c.verdict.stuck(now.stuck, TOTAL)] as [string, string, string]] : []),
    ...(breaks ? [["breaks", ...c.verdict.breaks(now.breaking, now.controls.join(", "))] as [string, string, string]] : []),
    ...(!stuck && !breaks ? [["fine", ...c.verdict.fine] as [string, string, string]] : []),
  ];
  return (
    <div className="verdict" role="status">
      {lines.map(([k, n, text]) => <p key={k} className={k === "fine" ? "" : "bad"}><strong><Count to={Number(n)} /></strong> <span>{text}</span></p>)}
    </div>
  );
}

/** The country, with the past year's requests moving across it. */
function Hero({ lang, rule, onOpen, onExample }: Props & { rule: Rule }) {
  const c = COPY[lang];
  const t = TEXT[lang];
  const canvas = useRef<HTMLCanvasElement>(null);
  const tags = useRef<(HTMLLIElement | null)[]>([]);
  const map = useRef<MapHandle | null>(null);
  const live = useRef(rule.now);
  live.current = rule.now;
  const { now } = rule;
  useEffect(() => { map.current?.show(now.journeys); }, [now]);
  useEffect(() => {
    let gone = false;
    void import("./map").then(({ createMap }) => {
      if (gone) return;
      map.current = createMap(canvas.current!, cities.map((id) => PLACES[id]!), calm, (spots) => spots.forEach((s, i) => {
        const el = tags.current[i];
        if (el) { el.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px)`; }
      }));
      map.current.show(live.current.journeys);
      canvas.current!.parentElement!.classList.add("ready");
    }).catch(() => { /* Without 3D the sentence, the answer and the cases below still work. */ });
    return () => { gone = true; map.current?.destroy(); map.current = null; };
  }, [lang]);
  const stuckIn = cities.map((_, i) => now.journeys.filter((j) => j.stuck && j.home === i).length);
  return (
    <section className="hero night">
      <div className="map" aria-hidden="true" dir="ltr">
        <canvas ref={canvas} />
        <ul>{cities.map((id, i) => (
          <li key={id} ref={(el) => { tags.current[i] = el; }} className={stuckIn[i] ? "bad" : ""}>
            <span><b dir={lang === "ar" ? "rtl" : "ltr"}>{stuckIn[i] ? <strong><Count to={stuckIn[i]!} /></strong> : null}{t.branch[id]}</b>{stuckIn[i] ? (c.valid.reason[reasons.find((r) => r.branch === id)?.kind ?? ""] ?? "") : c.flows}</span>
          </li>
        ))}</ul>
      </div>
      <div className="hero-top">
        <h1>{c.h1}</h1>
        <div className="calls">
          <button type="button" className="solid" onClick={onOpen}>{c.open}</button>
          <button type="button" className="line" onClick={onExample}>{c.tour}</button>
        </div>
      </div>
      <Sentence lang={lang} rule={rule} rise />
      <div className="answer">
        <Verdict c={c} now={now} />
        <p className="hint">{c.hint}</p>
      </div>
    </section>
  );
}

/** The same rule against every distinct case, one O each. */
function Cases({ lang, rule }: { lang: Lang; rule: Rule }) {
  const c = COPY[lang];
  return (
    <section className="cases night">
      <h2 className="rise"><Words text={c.casesTitle(rule.now.cases.length)} /></h2>
      <div className="cases-rule"><Sentence lang={lang} rule={rule} /><Verdict c={c} now={rule.now} /></div>
      <Field outcome={rule.now} t={TEXT[lang]} c={c.field} />
      <div className="under">
        <Legend c={c} tones={["same", "moved", "stuck", "breaks"]} />
        <p>{c.sample}</p>
      </div>
    </section>
  );
}

/** Counts to its new value, and says the final one to a screen reader. */
function Count({ to }: { to: number }) {
  const [shown, setShown] = useState(to);
  const was = useRef(to);
  useEffect(() => {
    const from = was.current;
    if (from === to) return;
    if (calm) { was.current = to; setShown(to); return; }
    let raf = 0;
    const start = performance.now();
    const step = (n: number) => {
      const u = Math.min(1, (n - start) / 700), e = 1 - (1 - u) ** 3;
      was.current = u === 1 ? to : Math.round(from + (to - from) * e);
      setShown(was.current);
      if (u < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return <>{num(shown)}</>;
}

/** A figure that counts up the first time it is seen. */
function Tally({ text }: { text: string }) {
  const el = useRef<HTMLSpanElement>(null);
  const full = Number(text.replaceAll(",", ""));
  const [to, setTo] = useState(calm ? full : 0);
  useEffect(() => {
    const seen = new IntersectionObserver(([e]) => { if (e!.isIntersecting) { setTo(full); seen.disconnect(); } }, { rootMargin: "0px 0px -15% 0px" });
    seen.observe(el.current!);
    return () => seen.disconnect();
  }, [full]);
  return <span ref={el} aria-label={text}><Count to={to} /></span>;
}

/** Each word rises out of its own line. */
const Words = ({ text }: { text: string }) => <>{text.split(" ").flatMap((w, i) => [<span key={i} className="up" style={{ "--n": i } as CSSProperties}><span>{w}</span></span>, " "])}</>;

/** A wall of cases that turn red under the pointer. */
function Wall() {
  const el = useRef<HTMLDivElement>(null);
  const over = (e: PointerEvent) => {
    const o = e.target as HTMLElement;
    if (!o.classList.contains("o")) return;
    o.classList.add("stuck");
    setTimeout(() => o.classList.remove("stuck"), 1400);
  };
  return <div className="wall" ref={el} aria-hidden="true" onPointerOver={over} onPointerDown={over}>{Array.from({ length: 96 }, (_, i) => <i key={i} className="o" />)}</div>;
}

const Legend = ({ c, tones }: { c: Copy; tones: Tone[] }) => <ul className="key">{tones.map((k) => <li key={k}><i className={`o ${k}`} />{c.legend[k]}</li>)}</ul>;

/** Why a request stops, drawn: an empty seat, a loop back to the requester, or one person in two seats. */
function Knot({ kind, steps, at }: { kind: string; steps: string[]; at: number }) {
  const x = (i: number) => 26 + i * (248 / (steps.length - 1));
  return (
    <div className="knot" aria-hidden="true">
      <svg viewBox="0 0 300 96">
        {steps.slice(1).map((_, i) => <line key={i} x1={x(i) + 20} x2={x(i + 1) - 20} y1="62" y2="62" className={i + 1 > at ? "off" : ""} />)}
        {(kind === "self_only" || kind === "same_person") && <path className="loop" d={`M${x(at)} 40C${x(at)} 4 ${x(kind === "self_only" ? 0 : at - 1)} 4 ${x(kind === "self_only" ? 0 : at - 1)} 40`} />}
        {steps.map((s, i) => <circle key={s} cx={x(i)} cy="62" r="18" className={i === at ? `hit ${kind}` : i > at ? "off" : ""} />)}
      </svg>
      <div>{steps.map((s, i) => <span key={s} className={i === at ? "hit" : ""}>{s}</span>)}</div>
    </div>
  );
}

/** The drawing stays in view while the four steps pass beside it. */
function How({ c, lang }: { c: Copy; lang: Lang }) {
  const t = TEXT[lang];
  const [at, setAt] = useState(0);
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const seen = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) setAt(Number((e.target as HTMLElement).dataset.i)); }), { rootMargin: "-55% 0px -40% 0px" });
    list.current!.querySelectorAll(":scope > li").forEach((li) => seen.observe(li));
    return () => seen.disconnect();
  }, [lang]);
  const blank: Outcome = { ...broken, cases: broken.cases.map((x) => ({ ...x, tone: "same" })) };
  const s = c.how.stat;
  const [figure, label] = [
    [c.how.steps[0]!.sum!(requesters.length, COMPANY.categories.length, broken.bands.length), c.cases(broken.cases.length)],
    [`${broken.stuck}`, s.stuck],
    [`${mandatory.length}`, s.controls],
    [`${repaired.stuck}`, s.fixed],
  ][at]!;
  return (
    <section className="how" id="how">
      <h2 className="rise"><Words text={c.how.title} /></h2>
      <div className="how-body">
        <div className="how-view">
          <p className={`how-stat s${at}`} key={at} dir={at === 0 ? "ltr" : undefined}><strong>{figure}</strong></p>
          <p className="how-label">{label}</p>
          <Field still outcome={at === 0 ? blank : at === 3 ? repaired : broken} t={t} c={c.field} />
        </div>
        <ol ref={list}>
          {c.how.steps.map((x, i) => (
            <li key={x.title} data-i={i} className={i === at ? "on" : ""}>
              <h3>{x.title}</h3>
              <p>{x.text(broken.cases.length)}</p>
              {i === 2 && <ul className="ids">{mandatory.map((m) => <li key={m.id}><code dir="ltr">{m.id}</code> {m.title[lang]}</li>)}</ul>}
              {i === 3 && <p className="small">{c.how.relies([...new Set(relies.map((r) => t.signsFor(t.person(r.personId), t.branch[r.branch]!)))].join(t.sep))}</p>}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Gate({ c, lang }: { c: Copy; lang: Lang }) {
  const [pick, setPick] = useState(0);
  const now = outcomeOf(TEMPTING[pick]!.ops);
  const cell = (label: ReactNode, value: ReactNode, bad = false) => <p className={bad ? "bad" : ""}><span>{label}</span><strong>{value}</strong></p>;
  return (
    <section className="refuse">
      <div>
        <h2 className="rise"><Words text={c.gate.title} /></h2>
        <p className="lead">{c.gate.text}</p>
        <div className="edits" role="group">
          {TEMPTING.map((e, i) => <button key={e.id} type="button" aria-pressed={i === pick} onClick={() => setPick(i)}>{c.gate.edit[e.id]}</button>)}
        </div>
      </div>
      <div className="ledger" aria-live="polite">
        <ul>
          {mandatory.map((m) => {
            const bad = now.controls.includes(m.id);
            return <li key={m.id} className={bad ? "bad" : ""}><i className={`o ${bad ? "stuck" : "same"}`} /><code dir="ltr">{m.id}</code><span>{m.title[lang]}</span><b>{bad ? c.gate.broken : c.gate.kept}</b></li>;
          })}
        </ul>
        <div className="ruling">{cell(c.gate.finishes, now.stuck)}{cell(c.gate.verdict, <em key={pick} className="stamp">{c.gate.refused}</em>, true)}</div>
      </div>
    </section>
  );
}
