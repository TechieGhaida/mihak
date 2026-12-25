import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { BRAND } from "../brand";
import { Landing } from "../landing/Landing";
import { COPY } from "../landing/copy";
import { Mark } from "./Mark";
import { OpenStage } from "./stages/OpenStage";
import { PeopleStage } from "./stages/PeopleStage";
import { PolicyStage } from "./stages/PolicyStage";
import { ProblemsStage } from "./stages/ProblemsStage";
import { ReleaseStage } from "./stages/ReleaseStage";
import { breaksMandatory, COMPANY, unverifiedMandatory, isStuck, type Replayed } from "../engine";
import type { Lang } from "./text";
import { deputyOps, HISTORY, useWorkbench, type Workbench } from "./useWorkbench";

const STAGES = ["policy", "problems", "people", "open", "release"] as const;
export type Stage = (typeof STAGES)[number];
/** The landing page, or one step of the tool. */
export type View = Stage | "home";
export type Go = (view: View) => void;
const TOUR: Stage[] = ["policy", "policy", "problems", "people", "people", "people", "release"];

/** ?lang= in a shared link wins, then the visitor's last choice, then English. */
function firstLang(): Lang {
  const linked = new URLSearchParams(location.search).get("lang");
  if (linked === "ar" || linked === "en") return linked;
  try { return localStorage.getItem(`${BRAND.key}-lang`) === "ar" ? "ar" : "en"; } catch { return "en"; }
}
const viewInUrl = (): View => STAGES.find((s) => s === location.hash.slice(1)) ?? (new URLSearchParams(location.search).has("example") ? "policy" : "home");
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function App() {
  const [lang, setLang] = useState<Lang>(firstLang);
  const [stage, setStage] = useState<View>(viewInUrl);
  const [tour, setTour] = useState<number | null>(null);
  const w = useWorkbench(lang);
  const { t } = w;

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    document.title = lang === "ar" ? `${BRAND.ar} · ${BRAND.line.ar}` : `${BRAND.name} · ${BRAND.line.en}`;
  }, [lang]);
  useEffect(() => {
    const onHash = () => setStage(viewInUrl());
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);
  // ?example opens a shared link on the broken policy instead of the clean one.
  useEffect(() => {
    if (new URLSearchParams(location.search).has("example") && w.ledger.length === 0) w.readSample();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Moves between stages. The stone shrinks into the strip under the header, or grows back out of it. */
  function go(next: View, change?: () => void) {
    const update = () => {
      change?.();
      setStage(next);
    };
    if (next !== stage) history.pushState(null, "", next === "home" ? location.pathname : `#${next}`);
    if (next !== stage && document.startViewTransition && !calm()) {
      // A resize or a second click cancels the animation, never the change itself.
      const v = document.startViewTransition(() => flushSync(update));
      v.ready.catch(() => {});
      v.finished.catch(() => {});
    }
    else update();
    if (next !== stage) scrollTo(0, 0);
  }

  /** Each stop sets the page to a known state, so the story reads the same every time. */
  function visit(stop: number) {
    go(TOUR[stop]!, () => {
      // The example starts from the original policy, so an earlier practice release is cleared.
      if (stop === 0) (w.ledger.length ? w.reset : w.discard)();
      if (stop === 1) w.readSample();
      if (stop === 3) {
        const all = w.findings.map((f) => w.repairs.get(f.key)?.[0]).find((r) => r?.alsoFixes === w.findings.length - 1);
        if (all) w.act(...all.ops);
      }
      if (stop === 4) w.setAway("r-mgr");
      if (stop === 5) w.act(...deputyOps(w.absences, w.ctx));
      if (stop === 6) w.setAway(null);
      setTour(stop);
    });
  }

  function switchLang() {
    const next = lang === "ar" ? "en" : "ar";
    setLang(next);
    w.translate(next);
    try { localStorage.setItem(`${BRAND.key}-lang`, next); } catch { /* storage is optional */ }
  }

  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const step = nav.current?.querySelector<HTMLElement>("[aria-current]");
    if (step) nav.current!.scrollTo({ left: step.offsetLeft - nav.current!.offsetLeft - (nav.current!.clientWidth - step.offsetWidth) / 2 });
  }, [stage, lang]);

  const holders = COMPANY.people.filter((p) => COMPANY.focusRole && p.roles.includes(COMPANY.focusRole)).map((p) => p.id);
  // The busiest person in the role under the draft.
  const finance = w.impact.load.find((l) => holders.includes(l.personId));
  const at = STAGES.findIndex((s) => s === stage);
  const last = tour === TOUR.length - 1;
  return (
    <div className={`app at-${stage}${tour === null ? "" : " touring"}`}>
      <header>
        <a className="brand" href="./" aria-label={`${t.brand}, ${t.home}`} onClick={(e) => { e.preventDefault(); setTour(null); go("home"); }}><Mark />{t.brand}</a>
        {stage !== "home" && <nav ref={nav}>
          {STAGES.map((s, i) => (
            <a key={s} href={`#${s}`} aria-current={s === stage ? "step" : undefined} onClick={(e) => { e.preventDefault(); go(s); }}>
              <span className="step">{i + 1}</span><b>{t.stage[s]}</b><Status w={w} stage={s} />
            </a>
          ))}
        </nav>}
        <div className="tools">
          {stage === "home" && <nav className="menu" aria-label={t.home}><a href="#how">{COPY[lang].menu.how}</a><a href="#proof">{COPY[lang].menu.proof}</a><a href="#limits">{COPY[lang].menu.limits}</a></nav>}
          {stage !== "home" && <button type="button" className="link" onClick={() => { setTour(null); go("policy", w.reset); }}>{t.reset}</button>}
          <button type="button" className="link" lang={lang === "ar" ? "en" : "ar"} onClick={switchLang}>{t.other}</button>
        </div>
      </header>
      {stage !== "policy" && stage !== "home" && <Strip w={w} onOpen={() => go("policy")} />}
      {stage === "home" && <Landing lang={lang} onOpen={() => go("policy")} onExample={() => visit(0)} />}
      {stage !== "home" && <main key={stage}>
        {stage === "policy" && <PolicyStage w={w} go={go} onTour={w.ledger.length === 0 && tour === null ? () => visit(0) : null} />}
        {stage === "problems" && <ProblemsStage w={w} />}
        {stage === "people" && <PeopleStage w={w} />}
        {stage === "open" && <OpenStage w={w} />}
        {stage === "release" && <ReleaseStage w={w} />}
        {stage !== "policy" && (
          <div className="steps">
            <button type="button" className="outline" onClick={() => go(STAGES[at - 1]!)}>{t.back}</button>
            <span>{t.stepOf(at + 1, STAGES.length)}</span>
            {at < STAGES.length - 1 && <button type="button" className="ink" onClick={() => go(STAGES[at + 1]!)}>{t.next}: {t.stage[STAGES[at + 1]!]}</button>}
          </div>
        )}
      </main>}
      {stage !== "home" && <footer><span>{t.synthetic}</span> <span>{BRAND.rights[lang]}</span></footer>}
      {tour !== null && (
        <aside className="tour" aria-live="polite">
          <p>{t.tour(tour, { total: HISTORY.history.length, problems: w.fresh, blocked: w.shown.blocked, financeBefore: finance?.before ?? 0, financeAfter: finance?.after ?? 0 })}</p>
          <div>
            <span dir="ltr">{tour + 1} / {TOUR.length}</span>
            <button type="button" className="link" onClick={() => setTour(null)}>{t.tourClose}</button>
            <button type="button" className="ink" onClick={() => (last ? (setTour(null), go("policy")) : visit(tour + 1))}>{last ? t.tourEnd : t.tourNext}</button>
          </div>
        </aside>
      )}
    </div>
  );
}

function Status({ w, stage }: { w: Workbench; stage: Stage }) {
  const { status } = w.t;
  const uncovered = w.absences.filter((a) => !a.covered).length;
  const affected = w.edited ? w.plan.filter((p) => p.class !== "unaffected").length : 0;
  const [text, tone] = {
    policy: [w.edited ? status.edits : status.noEdits, w.edited ? "gold" : ""],
    problems: [w.fresh ? w.t.problems(w.fresh) : w.findings.length ? w.t.oldProblems : status.clear, w.fresh ? "red" : ""],
    people: [status.uncovered(uncovered), ""],
    open: [status.decisions(affected), ""],
    release: [status[w.readiness], w.readiness === "blocked" ? "red" : w.readiness === "no_change" ? "" : "gold"],
  }[stage] as [string, string];
  return <small className={tone}>{text}</small>;
}

const toneOf = (m: Replayed) => (isStuck(m.after) ? "stuck" : breaksMandatory(m.after) || unverifiedMandatory(m.after) ? "unsafe" : m.change === "route" ? "gold" : "pale");

/** Last year's requests as one row of marks, smallest to largest. The stone, seen edge-on. */
function Strip({ w, onOpen }: { w: Workbench; onOpen: () => void }) {
  const { t } = w;
  const marks = useMemo(() => [...w.shown.rows].sort((a, b) => a.request.amount - b.request.amount), [w.shown.rows]);
  return (
    <div className="strip">
      <svg viewBox={`0 0 ${marks.length} 10`} preserveAspectRatio="none" aria-hidden="true">
        {marks.map((m, i) => (
          <rect key={m.request.id} x={i + 0.2} width={0.6} y={0} height={10} className={toneOf(m)} />
        ))}
      </svg>
      {w.away && (
        <p aria-live="polite">
          <b>{t.awayNow(t.person(w.away))}</b> <span className={w.shown.blocked ? "" : "ok"}>{t.awayRuling(w.shown.blocked)}</span>
          <button type="button" className="link" onClick={onOpen}>{t.seeOnStone}</button>
          <button type="button" className="link" onClick={() => w.setAway(null)}>{t.comeBack}</button>
        </p>
      )}
    </div>
  );
}
