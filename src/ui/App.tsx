import { useEffect, useMemo, useState } from "react";
import {
  absenceTest, append, applyOps, BASE_POLICY, BRANCHES, CATEGORIES, checkProposal, findSplits, firstTampered, inCell, ORG, planTransitions,
  readMemoLocally, repairsFor, replay, ROLES, samePolicy, seed, verify, whileAway,
  type CheckedProposal, type Finding, type Move, type Op, type OpenRequest, type Policy, type Proposal, type Release, type Role,
} from "../engine";
import { edition } from "../edition";
import { AbsencePanel, deputiesFor } from "./AbsencePanel";
import { Stone } from "./Stone";
import { num, SAMPLE_MEMO, TEXT, type Lang, type Text } from "./text";

const SEED = seed();
const STORE = "mihak-v1";
const AUTHOR = "analyst";
const APPROVERS = ["d-ceo", "d-br", AUTHOR];

interface Saved { ledger: Release[]; open: OpenRequest[] }
function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) ?? "") as Saved;
    if (Array.isArray(s.ledger) && Array.isArray(s.open)) return s;
  } catch { /* first visit or unreadable storage */ }
  return { ledger: [], open: SEED.open };
}

/** ?lang= in a shared link wins, then the visitor's last choice, then English. */
function firstLang(): Lang {
  const linked = new URLSearchParams(location.search).get("lang");
  if (linked === "ar" || linked === "en") return linked;
  try { return localStorage.getItem("mihak-lang") === "ar" ? "ar" : "en"; } catch { return "en"; }
}

type Reading = CheckedProposal & { by: "remote" | "offline" | "built-in" };
const TOUR_STOPS = ["slab", "slab", "slab", "slab", "absence", "release"];

export function App() {
  const [lang, setLang] = useState<Lang>(firstLang);
  const [saved, setSaved] = useState(load);
  const versions = useMemo(() => [BASE_POLICY, ...saved.ledger.map((r) => r.policy)], [saved.ledger]);
  const base = versions.at(-1)!;
  const [draft, setDraft] = useState<Policy>(base);
  const [memo, setMemo] = useState<string | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [busy, setBusy] = useState(false);
  const [moves, setMoves] = useState<Record<string, Move>>({});
  const [focus, setFocus] = useState<string | null>(null);
  const [approver, setApprover] = useState(APPROVERS[0]!);
  const [note, setNote] = useState("");
  const [tampered, setTampered] = useState(-1);
  const [away, setAway] = useState<string | null>(null);
  const [tour, setTour] = useState<number | null>(null);
  const t = TEXT[lang];
  const switchLang = () => {
    const next = lang === "ar" ? "en" : "ar";
    setLang(next);
    setReading(null);
    try { localStorage.setItem("mihak-lang", next); } catch { /* storage is optional */ }
  };
  const memoText = memo ?? SAMPLE_MEMO[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  }, [lang]);
  useEffect(() => {
    try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* storage is optional */ }
    void firstTampered(saved.ledger).then(setTampered);
  }, [saved]);

  const { findings, cellCount } = useMemo(() => verify(base, draft, ORG), [base, draft]);
  const impact = useMemo(() => replay(base, draft, ORG, SEED.history), [base, draft]);
  const shown = useMemo(
    () => (away ? replay(base, draft, ORG, SEED.history, whileAway(ORG, away, draft.deputies?.[away])) : impact),
    [away, base, draft, impact],
  );
  const absences = useMemo(() => absenceTest(draft, ORG, SEED.history), [draft]);
  const repairs = useMemo(() => new Map(findings.map((f) => [f.key, repairsFor(f, base, draft, ORG, findings)])), [findings, base, draft]);
  const plan = useMemo(() => planTransitions(versions, draft, ORG, saved.open), [versions, draft, saved.open]);
  const splits = useMemo(() => findSplits(base, draft, "finance", SEED.history), [base, draft]);
  const hits = useMemo(
    () => new Map(findings.map((f) => [f.key, new Set(SEED.history.filter((r) => f.cells.some((c) => inCell(c, r))).map((r) => r.id))])),
    [findings],
  );
  const edited = !samePolicy(base, draft);
  const fresh = findings.filter((f) => f.isNew).length;
  const act = (...ops: Op[]) => { setFocus(null); setDraft((d) => applyOps(d, ops)); };
  const decision = (id: string, blocked: boolean, advice: Move): Move => (blocked ? "keep" : (moves[id] ?? advice));

  function take(text: string, proposal: Proposal, by: Reading["by"]) {
    const checked = checkProposal(text, base, proposal);
    const next = applyOps(base, checked.ops.map((o) => o.op));
    setReading({ ...checked, by });
    setFocus(null);
    setAway(null);
    setDraft(next);
    return next;
  }

  async function readMemo() {
    if (!edition.reader) return void take(memoText, readMemoLocally(memoText, base), "built-in");
    setBusy(true);
    try {
      take(memoText, await edition.reader.read(memoText, base), "remote");
    } catch {
      take(memoText, readMemoLocally(memoText, base), "offline");
    }
    setBusy(false);
  }

  /** Each stop sets the page to a known state, so the story reads the same every time. */
  function goTo(stop: number) {
    const sample = SAMPLE_MEMO[lang];
    if (stop === 0) { setDraft(base); setReading(null); setAway(null); setFocus(null); }
    if (stop === 1) { setMemo(null); take(sample, readMemoLocally(sample, base), "built-in"); }
    if (stop === 2) {
      const next = findings.map((f) => repairs.get(f.key)?.[0]).find((r) => r && r.alsoFixes === findings.length - 1);
      if (next) act(...next.ops);
    }
    if (stop === 3) setAway("d-mgr");
    if (stop === 4) { act({ type: "set_deputies", deputies: deputiesFor(absences) }); }
    if (stop === 5) setAway(null);
    setTour(stop);
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(TOUR_STOPS[stop]!)?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: stop < 4 ? "start" : "center" });
  }

  async function release() {
    const policy = { ...draft, version: base.version + 1 };
    const ledger = await append(saved.ledger, { policy, note, authorId: AUTHOR, approverId: approver, at: new Date().toISOString() });
    const moved = new Set(plan.filter((p) => !p.same && decision(p.request.id, p.moveBlocked, p.advice) === "move").map((p) => p.request.id));
    setSaved({ ledger, open: saved.open.map((o) => (moved.has(o.id) ? { ...o, policyVersion: policy.version } : o)) });
    setDraft(policy);
    setReading(null);
    setMoves({});
    setNote("");
    setAway(null);
    setTour(null);
  }

  function reset() {
    setSaved({ ledger: [], open: SEED.open });
    setDraft(BASE_POLICY);
    setReading(null); setMoves({}); setMemo(null); setNote(""); setFocus(null); setAway(null); setTour(null);
  }

  // ?example opens a shared link on the broken policy instead of the clean one.
  useEffect(() => {
    if (new URLSearchParams(location.search).has("example") && saved.ledger.length === 0) take(SAMPLE_MEMO[lang], readMemoLocally(SAMPLE_MEMO[lang], base), "built-in");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const peak = Math.max(1, ...impact.load.flatMap((l) => [l.before, l.after]));
  return (
    <>
      <header>
        <strong className="brand">{t.brand}</strong>
        <span className="context">{t.synthetic}</span>
        <button type="button" className="quiet" onClick={reset}>{t.reset}</button>
        <button type="button" className="quiet" lang={lang === "ar" ? "en" : "ar"} onClick={switchLang}>{t.other}</button>
      </header>
      <main>
        <div className="intro">
          <div>
            <h1>{t.headline}</h1>
            <p>{t.sub}</p>
          </div>
          {saved.ledger.length === 0 && tour === null && <button type="button" className="primary" onClick={() => goTo(0)}>{t.tourStart}</button>}
        </div>

        <div className="bench">
          <div className="rail">
            <section>
              <h2><label htmlFor="memo">{t.memoTitle}</label></h2>
              <p className="hint">{t.memoHint}</p>
              <textarea id="memo" rows={6} value={memoText} onChange={(e) => setMemo(e.target.value)} />
              <button type="button" className="primary" disabled={busy || !memoText.trim()} onClick={() => void readMemo()}>{busy ? t.reading : t.read}</button>
              <div aria-live="polite">{reading && <ReadingResult r={reading} t={t} lang={lang} />}</div>
            </section>
            <PolicyEditor {...{ base, draft, t, act, edited }} onDiscard={() => { setDraft(base); setReading(null); setFocus(null); }} />
          </div>

          <div className="trial">
            <section className={away ? "slab with-absence" : "slab"} id="slab">
              <div className="slab-head">
                <h2>{t.stoneTitle(SEED.history.length)}</h2>
                <p>{t.stoneHint}</p>
                <ul className="legend">
                  {(["same", "changed", "stuck", "unsafe"] as const).map((k) => <li key={k} className={k}>{t.legend[k]}</li>)}
                </ul>
              </div>
              {away && (
                <p className="away-now">{t.awayNow(t.person(away))}
                  <button type="button" onClick={() => setAway(null)}>{t.comeBack}</button>
                </p>
              )}
              <Stone rows={shown.rows} base={base} draft={draft} t={t} lang={lang} highlight={focus ? (hits.get(focus) ?? null) : null} onThreshold={(ruleId, above) => act({ type: "set_threshold", ruleId, above })} />
            </section>

            <section className="verdict" aria-live="polite">
              <div className={(away ? shown.blocked : fresh) ? "ruling bad" : "ruling"}>
                <h2>{away ? t.awayRuling(shown.blocked) : fresh ? t.problems(fresh) : findings.length ? t.oldProblems : t.clean}</h2>
                <p>{away ? t.person(away) : t.proof(cellCount)}</p>
              </div>
              {edited && !away && (
                <dl>
                  <div><dd>{impact.changed}</dd><dt>{t.changedCount}</dt></div>
                  <div className={impact.blocked ? "bad" : ""}><dd>{impact.blocked}</dd><dt>{t.blockedCount}</dt></div>
                  <div><dd dir="ltr">{impact.addedDays > 0 ? "+" : ""}{impact.addedDays.toFixed(1)}</dd><dt>{t.daysCount}</dt></div>
                </dl>
              )}
            </section>

            {findings.length > 0 && (
              <ul className="findings">
                {findings.map((f) => (
                  <FindingRow key={f.key} f={f} t={t} hits={hits.get(f.key)!.size} repairs={repairs.get(f.key)!} onFix={(ops) => act(...ops)} onFocus={(on) => setFocus(on && hits.get(f.key)!.size ? f.key : null)} />
                ))}
              </ul>
            )}

            <AbsencePanel rows={absences} away={away} t={t} act={act} onAway={(id) => {
              setAway(id);
              if (id) document.getElementById("slab")?.scrollIntoView({ block: "start" });
            }} />
          </div>
        </div>

        <div className="after">
          <section>
            <h2>{t.loadTitle}</h2>
            <p className="hint">{t.loadHint}{impact.blocked > 0 && <> <em>{t.loadCaveat(impact.blocked)}</em></>}</p>
            <ul className="legend light"><li className="was">{t.before}</li><li className="now">{t.after}</li></ul>
            <ul className="load">
              {impact.load.map((l) => (
                <li key={l.personId}>
                  <span>{t.person(l.personId)}</span>
                  <span className="bars" aria-hidden="true">
                    <i className="was" style={{ width: `${(l.before / peak) * 100}%` }} />
                    <i className={l.after > l.before ? "now up" : "now"} style={{ width: `${(l.after / peak) * 100}%` }} />
                  </span>
                  <span className="figure" dir="ltr">{l.before === l.after ? l.after : <>{l.before} → <b>{l.after}</b></>}</span>
                </li>
              ))}
            </ul>
            {edition.WorkloadPanel && <edition.WorkloadPanel base={base} draft={draft} org={ORG} history={SEED.history} lang={lang} act={act} />}
          </section>

          <section>
            <h2>{t.splitTitle}</h2>
            {splits.length === 0 ? <p className="hint">{t.noSplits}</p> : (
              <>
                <p className="hint">{t.splitHint(splits[0]!.threshold)}</p>
                <ul className="splits">
                  {splits.map((g) => (
                    <li key={g.requests[0]!.id}>
                      <span>{t.person(g.requests[0]!.requesterId)}</span>
                      <span dir="ltr">{g.requests.map((r) => num(r.amount)).join(" + ")} = <b>{num(g.total)}</b></span>
                    </li>
                  ))}
                </ul>
                {edited && <p>{t.caught(splits.filter((g) => g.caughtByDraft).length, splits.length)}</p>}
              </>
            )}
          </section>
        </div>

        <section className="open">
          <h2>{t.openTitle}</h2>
          <p className="hint">{t.openHint}</p>
          <div className="scroll">
            <table>
              <tbody>
                {plan.map((p) => {
                  const choice = decision(p.request.id, p.moveBlocked, p.advice);
                  const left: Role[] = choice === "move" ? p.remainingIfMoved : p.remainingIfKept;
                  return (
                    <tr key={p.request.id}>
                      <th scope="row" dir="ltr">{p.request.id}</th>
                      <td>{t.person(p.request.requesterId)}</td>
                      <td className="figure">{num(p.request.amount)} {t.sar}</td>
                      <td>{t.signedBy(p.request.signatures.length)}</td>
                      <td>{t.remaining}: {left.length ? left.map((r) => t.role[r]).join(t.sep) : t.done}</td>
                      <td>
                        {!edited || p.same ? <span className="hint">{edited ? t.noDiff : t.version(p.request.policyVersion)}</span>
                          : p.moveBlocked ? <span className="warn">{t.cantMove}</span>
                          : (
                            <span className="choice" role="group" aria-label={p.request.id}>
                              {(["keep", "move"] as const).map((m) => (
                                <button key={m} type="button" aria-pressed={choice === m} onClick={() => setMoves({ ...moves, [p.request.id]: m })}>{t[m]}</button>
                              ))}
                            </span>
                          )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <div className="after">
          <section id="release">
            <h2>{t.releaseTitle}</h2>
            <p className={fresh ? "warn" : "hint"}>{!edited ? t.noChange : fresh ? t.blocked : t.ready}</p>
            <form onSubmit={(e) => { e.preventDefault(); void release(); }}>
              <p>{t.author}: {t.person(AUTHOR)}</p>
              <label>{t.approver}
                <select value={approver} onChange={(e) => setApprover(e.target.value)}>
                  {APPROVERS.map((id) => <option key={id} value={id} disabled={id === AUTHOR}>{t.person(id)}</option>)}
                </select>
              </label>
              <label>{t.note}<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
              <button type="submit" className="primary" disabled={!edited || fresh > 0}>{t.release(base.version + 1)}</button>
            </form>
          </section>
          <section>
            <h2>{t.history}</h2>
            {saved.ledger.length > 0 && <p className={tampered < 0 ? "hint" : "warn"}>{tampered < 0 ? t.intact : t.tampered}</p>}
            <ol className="ledger">
              {[...saved.ledger].reverse().map((r) => (
                <li key={r.hash}>
                  <b>{t.version(r.policy.version)}</b>
                  <code dir="ltr">{r.hash.slice(0, 10)}</code>
                  <span>{r.note} {t.approver}: {t.person(r.approverId)}</span>
                  {r.policy.version !== base.version && <button type="button" className="quiet" onClick={() => setDraft(r.policy)}>{t.restore}</button>}
                </li>
              ))}
              <li>
                <b>{t.version(1)}</b><span>{t.original}</span>
                {base.version !== 1 && <button type="button" className="quiet" onClick={() => setDraft(BASE_POLICY)}>{t.restore}</button>}
              </li>
            </ol>
          </section>
        </div>
      </main>
      {tour !== null && (
        <aside className="tour" aria-live="polite">
          <p>{t.tour(tour, {
            total: SEED.history.length, problems: fresh, blocked: shown.blocked,
            financeBefore: impact.load.find((l) => l.personId === "d-fin")?.before ?? 0,
            financeAfter: impact.load.find((l) => l.personId === "d-fin")?.after ?? 0,
          })}</p>
          <div>
            <span dir="ltr">{tour + 1} / {TOUR_STOPS.length}</span>
            <button type="button" className="quiet" onClick={() => setTour(null)}>{t.tourClose}</button>
            <button type="button" className="primary" onClick={() => (tour === TOUR_STOPS.length - 1 ? setTour(null) : goTo(tour + 1))}>
              {tour === TOUR_STOPS.length - 1 ? t.tourEnd : t.tourNext}
            </button>
          </div>
        </aside>
      )}
    </>
  );
}

function ReadingResult({ r, t, lang }: { r: Reading; t: Text; lang: Lang }) {
  const quotes = [...new Set(r.ops.map((o) => o.quote))];
  return (
    <div className="reading">
      <p className="hint">{r.by === "remote" ? edition.reader?.label[lang] : <>{r.by === "offline" && <>{edition.reader?.offline[lang]} </>}{t.builtInReader}</>}</p>
      {r.ops.length + r.unresolved.length + r.rejected.length === 0 && <p>{t.nothing}</p>}
      {quotes.length > 0 && <><h3>{t.applied}</h3><ul>{quotes.map((q) => <li key={q}>{q}</li>)}</ul></>}
      {r.unresolved.length > 0 && <><h3>{t.unresolved}</h3><ul className="open-question">{r.unresolved.map((u) => <li key={u.quote}>{u.quote}</li>)}</ul></>}
      {r.rejected.length > 0 && <><h3>{t.rejected}</h3><ul className="dropped">{r.rejected.map((x, i) => <li key={i}>{x.quote} ({t.rejection[x.reason]})</li>)}</ul></>}
    </div>
  );
}

interface EditorProps { base: Policy; draft: Policy; t: Text; edited: boolean; act: (...ops: Op[]) => void; onDiscard: () => void }
function PolicyEditor({ base, draft, t, edited, act, onDiscard }: EditorProps) {
  const [newRole, setNewRole] = useState<Role>("branch");
  return (
    <section>
      <h2>{t.policyTitle}</h2>
      <ol className="rules">
        {draft.rules.map((r) => {
          const old = base.rules.find((b) => b.id === r.id);
          const limits = [...(r.branches ?? []).map((b) => t.branch[b]), ...(r.categories ?? []).map((c) => t.category[c])];
          const narrowed = (r.branches && r.branches.length < BRANCHES.length) || (r.categories && r.categories.length < CATEGORIES.length);
          return (
            <li key={r.id} className={JSON.stringify(old) === JSON.stringify(r) ? "" : "edited"}>
              <p>
                <b>{t.role[r.role]}</b> {t.signs}{" "}
                <Amount value={r.above} label={`${t.role[r.role]} ${t.signs}`} onChange={(above) => act({ type: "set_threshold", ruleId: r.id, above })} /> {t.sar}
              </p>
              {narrowed && <p className="hint">{t.only}: {limits.join(t.sep)}</p>}
              <div className="rule-foot">
                <select aria-label={`${t.within}: ${t.role[r.role]}`} value={r.reach} onChange={(e) => act({ type: "set_reach", ruleId: r.id, reach: e.target.value as "branch" | "company" })}>
                  <option value="branch">{t.reach.branch}</option>
                  <option value="company">{t.reach.company}</option>
                </select>
                <button type="button" className="quiet" aria-label={`${t.remove}: ${t.role[r.role]}`} onClick={() => act({ type: "remove_rule", ruleId: r.id })}>{t.remove}</button>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="rule-foot">
        <select aria-label={t.addRule} value={newRole} onChange={(e) => setNewRole(e.target.value as Role)}>
          {ROLES.map((r) => <option key={r} value={r}>{t.role[r]}</option>)}
        </select>
        <button type="button" className="quiet" onClick={() => act({ type: "add_rule", role: newRole, above: 30_000, reach: "company" })}>{t.addRule}</button>
      </div>
      {([["requesterCannotApprove", t.noSelf], ["distinctApprovers", t.distinct]] as const).map(([control, label]) => (
        <label key={control} className="check">
          <input type="checkbox" checked={draft.controls[control]} onChange={(e) => act({ type: "set_control", control, value: e.target.checked })} />{label}
        </label>
      ))}
      <button type="button" className="secondary" disabled={!edited} onClick={onDiscard}>{t.discard}</button>
    </section>
  );
}

/** Commits on blur or Enter so half-typed numbers never reach the engine. */
function Amount({ value, label, onChange }: { value: number; label: string; onChange: (n: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    const n = Number((text ?? "").replace(/[^\d]/g, ""));
    if (text !== null && text.trim() && Number.isFinite(n) && n !== value) onChange(Math.min(n, 10_000_000));
    setText(null);
  };
  return <input className="amount" dir="ltr" inputMode="numeric" aria-label={label} value={text ?? num(value)} onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />;
}

interface FindingProps { f: Finding; t: Text; hits: number; repairs: ReturnType<typeof repairsFor>; onFix: (ops: Op[]) => void; onFocus: (on: boolean) => void }
function FindingRow({ f, t, hits, repairs, onFix, onFocus }: FindingProps) {
  const [title, detail] = t.finding(f);
  return (
    <li className={f.isNew ? "" : "old"} onPointerEnter={() => onFocus(true)} onPointerLeave={() => onFocus(false)}>
      <div>
        <h3>{title}</h3>
        <p>{detail}</p>
        <p className="hint">{t.range(f.lo, f.hi)}{t.sep}{hits ? t.affected(hits) : t.neverSeen}{!f.isNew && <>{t.sep}{t.isOld}</>}</p>
      </div>
      <div className="fixes">
        {repairs.length === 0 ? <p className="hint">{t.noFix}</p> : (
          <>
            <p className="hint">{t.fixes}</p>
            {repairs.map((r) => (
              <button key={r.id} type="button" className="secondary" onClick={() => onFix(r.ops)}>
                {t.repair[r.id]}{r.alsoFixes > 0 && <small>{t.alsoFixes(r.alsoFixes)}</small>}
              </button>
            ))}
          </>
        )}
      </div>
    </li>
  );
}
