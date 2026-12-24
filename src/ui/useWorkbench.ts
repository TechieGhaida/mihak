import { useDeferredValue, useEffect, useMemo, useState } from "react";
import {
  applyOps, approverFault, assess, BASE_POLICY, checkProposal, collectEvidence, COMPANY, contextOn, CONTROLS, decisionFor, findSplits, firstTampered, gateFor, grantsFor,
  inCell, moveOpen, readiness, readMemoLocally, release as recordRelease, ReleaseRefused, repairsFor, replay, samePolicy, seed, verify,
  type Absence, type CheckedProposal, type Context, type GateId, type MemoRecord, type Move, type Op, type OpenRequest, type Policy, type Proposal, type RefusalCode, type Release, type ReleaseInput, type Ruling, type Transition,
} from "../engine";
import { BRAND } from "../brand";
import { edition } from "../edition";
import { SAMPLE_MEMO, TEXT, type Lang } from "./text";

export const HISTORY = seed();
export const AUTHOR = COMPANY.release.authors[0]!;
export const APPROVERS = [...COMPANY.release.approvers, AUTHOR];
const STORE = `${BRAND.key}-ledger`;

interface Saved { ledger: Release[]; open: OpenRequest[] }
function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) ?? "") as Saved;
    if (Array.isArray(s.ledger) && Array.isArray(s.open)) return s;
  } catch { /* first visit or unreadable storage */ }
  return { ledger: [], open: HISTORY.open };
}
const head = (ledger: Release[]) => ledger.at(-1)?.hash ?? "";

function today(): string {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
}

export type Reading = CheckedProposal & { by: "remote" | "offline" | "built-in"; memo: string; rulings: Record<number, Ruling>; confirmedOps: number[] };

/** Propose the best allowed deputy for everyone who has none. */
export const deputyOps = (rows: Absence[], ctx: Context): Op[] => {
  const missing = rows.filter((r) => !r.covered && r.suitable[0]);
  return missing.length ? [{ type: "set_delegations", from: missing.map((r) => r.personId), delegations: missing.flatMap((r) => grantsFor(r.personId, r.suitable[0]!, ctx)) }] : [];
};

/** All state of one policy change, from memo to release. The stages only display it. */
export function useWorkbench(lang: Lang) {
  const [saved, setSaved] = useState(load);
  const [on] = useState(today);
  const ctx = useMemo(() => contextOn(on), [on]);
  const versions = useMemo(() => [BASE_POLICY, ...saved.ledger.map((r) => r.policy)], [saved.ledger]);
  const base = versions.at(-1)!;
  const [draft, setDraft] = useState<Policy>(base);
  const [memo, setMemo] = useState<string | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [moves, setMoves] = useState<Record<string, Move>>({});
  const [accepted, setAccepted] = useState<GateId[]>([]);
  const [away, setAway] = useState<string | null>(null);
  const [tampered, setTampered] = useState(-1);
  const memoText = memo ?? SAMPLE_MEMO[lang];

  useEffect(() => {
    try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* storage is optional */ }
    void firstTampered(saved.ledger).then(setTampered);
  }, [saved]);

  const checked = useMemo(() => verify(base, draft, ctx), [base, draft, ctx]);
  const { findings } = checked;
  const impact = useMemo(() => replay(base, draft, ctx, HISTORY.history), [base, draft, ctx]);
  const shown = useMemo(
    () => (away ? replay(base, draft, ctx, HISTORY.history, { ...ctx, away: [away], proposedGrants: true }) : impact),
    [away, base, draft, ctx, impact],
  );
  const repairs = useMemo(() => new Map(findings.map((f) => [f.key, repairsFor(f, base, draft, ctx, findings)])), [findings, base, draft, ctx]);
  const splits = useMemo(() => (COMPANY.focusRole ? findSplits(base, draft, COMPANY.focusRole, HISTORY.history, COMPANY.minorUnits) : []), [base, draft]);
  const hits = useMemo(
    () => new Map(findings.map((f) => [f.key, HISTORY.history.filter((r) => f.cells.some((c) => inCell(c, r))).length])),
    [findings],
  );

  // Absences are slower to test, so they may trail a drag. Nothing can be released while they do.
  const settled = useDeferredValue(draft);
  const memoRecord = useMemo((): MemoRecord | undefined => reading ? { text: reading.memo, questions: reading.unresolved.map((q, i) => (reading.rulings[i] ? { ...q, ruling: reading.rulings[i] } : q)),
    // The built-in reader only repeats what the sentence says. An outside reader is a guess until a person agrees.
    ...(reading.by === "remote" ? { proposed: reading.ops.map((o, i) => ({ ...o, confirmed: reading.confirmedOps.includes(i) })) } : {}) } : undefined, [reading]);
  const common = useMemo(() => ({ company: COMPANY, controls: CONTROLS, on, versions, draft: settled, history: HISTORY.history, open: saved.open, parent: head(saved.ledger) }), [on, versions, settled, saved]);
  const assessment = useMemo(() => assess({ ...common, moves: {} }), [common]);
  const input = useMemo((): ReleaseInput => ({ ...common, moves, ...(memoRecord ? { memo: memoRecord } : {}) }), [common, moves, memoRecord]);
  const gate = useMemo(() => gateFor(input, assessment), [input, assessment]);

  /** A risk was accepted for one draft. After an edit it has to be accepted again. */
  const act = (...ops: Op[]) => {
    setAccepted([]);
    setDraft((d) => applyOps(d, ops));
  };
  const decision = (t: Transition): Move => decisionFor(t, moves);
  const settle = (i: number, ruling?: Ruling) => setReading((r) => {
    if (!r) return r;
    const { [i]: _, ...rest } = r.rulings;
    return { ...r, rulings: ruling ? { ...rest, [i]: ruling } : rest };
  });

  const confirmOp = (i: number, yes: boolean) => setReading((r) => r && { ...r, confirmedOps: yes ? [...r.confirmedOps.filter((x) => x !== i), i] : r.confirmedOps.filter((x) => x !== i) });

  function interpret(text: string, proposal: Proposal, by: Reading["by"]): Reading {
    return { ...checkProposal(text, base, proposal, COMPANY), by, memo: text, rulings: {}, confirmedOps: [] };
  }
  function take(next: Reading) {
    setReading(next);
    setEditing(false);
    setAway(null);
    setDraft(applyOps(base, next.ops.map((o) => o.op)));
  }

  async function readMemo() {
    const local = (by: Reading["by"]) => interpret(memoText, readMemoLocally(memoText, base, COMPANY), by);
    if (!edition.reader) return take(local("built-in"));
    setBusy(true);
    try {
      take(interpret(memoText, await edition.reader.read(memoText, base, COMPANY), "remote"));
    } catch {
      take(local("offline"));
    }
    setBusy(false);
  }

  const sampleReading = (l: Lang) => interpret(SAMPLE_MEMO[l], readMemoLocally(SAMPLE_MEMO[l], base, COMPANY), "built-in");
  function readSample() {
    setMemo(null);
    take(sampleReading(lang));
  }
  /** The sample memo exists in both languages. A memo the user pasted stays as it was written, with its open questions. */
  function translate(to: Lang) {
    setReading((r) => (r && r.memo === SAMPLE_MEMO[lang] ? { ...sampleReading(to), rulings: r.rulings } : r));
  }

  async function release(approverId: string, note: string): Promise<RefusalCode | null> {
    try {
      // Another tab may have released in the meantime.
      if (settled !== draft || head(load().ledger) !== input.parent) throw new ReleaseRefused("stale");
      const evidence = await collectEvidence(input);
      const ledger = await recordRelease(saved.ledger, input, evidence, { authorId: AUTHOR, approverId, note, accepted, at: new Date().toISOString() });
      const { policy } = ledger.at(-1)!;
      setSaved({ ledger, open: moveOpen(saved.open, assessment.transitions, moves, policy.version) });
      setDraft(policy);
      clear();
      return null;
    } catch (e) {
      if (e instanceof ReleaseRefused) return e.code;
      throw e;
    }
  }

  function clear() {
    setReading(null);
    setEditing(false);
    setMoves({});
    setAccepted([]);
    setAway(null);
  }
  function discard() {
    setDraft(base);
    clear();
  }
  function restore(policy: Policy) {
    clear();
    setDraft(policy);
  }
  function reset() {
    setSaved({ ledger: [], open: HISTORY.open });
    setDraft(BASE_POLICY);
    setMemo(null);
    clear();
  }

  return {
    lang, t: TEXT[lang], ctx, base, draft, ledger: saved.ledger, tampered,
    memoText, setMemo, reading, editing, setEditing, settle, confirmOp, busy, readMemo, readSample, translate,
    checked, findings, repairs, hits, impact, shown, splits,
    absences: assessment.absences, joint: assessment.joint, plan: assessment.transitions,
    input, gate, checking: settled !== draft, readiness: readiness(input, gate, accepted), accepted,
    accept: (id: GateId, yes: boolean) => setAccepted((all) => (yes ? [...all.filter((x) => x !== id), id] : all.filter((x) => x !== id))),
    approverFault: (id: string) => approverFault(input, AUTHOR, id),
    fresh: findings.filter((f) => f.isNew).length,
    edited: !samePolicy(base, draft),
    away, setAway, act, decision, setMove: (id: string, m: Move) => setMoves((all) => ({ ...all, [id]: m })),
    release, discard, restore, reset,
  };
}
export type Workbench = ReturnType<typeof useWorkbench>;
