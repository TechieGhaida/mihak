import { useEffect, useMemo, useState } from "react";
import {
  absenceTest, append, applyOps, BASE_POLICY, checkProposal, findSplits, firstTampered, inCell, ORG, planTransitions, readMemoLocally,
  repairsFor, replay, samePolicy, seed, verify, whileAway,
  type Absence, type CheckedProposal, type Move, type Op, type OpenRequest, type Policy, type Proposal, type Release, type Transition,
} from "../engine";
import { edition } from "../edition";
import { SAMPLE_MEMO, TEXT, type Lang } from "./text";

export const HISTORY = seed();
export const AUTHOR = "analyst";
export const APPROVERS = ["d-ceo", "d-br", AUTHOR];
const STORE = "mihak-v1";

interface Saved { ledger: Release[]; open: OpenRequest[] }
function load(): Saved {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) ?? "") as Saved;
    if (Array.isArray(s.ledger) && Array.isArray(s.open)) return s;
  } catch { /* first visit or unreadable storage */ }
  return { ledger: [], open: HISTORY.open };
}

export type Reading = CheckedProposal & { by: "remote" | "offline" | "built-in"; memo: string };

export const deputiesFor = (rows: Absence[]) =>
  Object.fromEntries(rows.filter((r) => !r.covered && r.suitable[0]).map((r) => [r.personId, r.suitable[0]!]));

/** All state of one policy change, from memo to release. The stages only display it. */
export function useWorkbench(lang: Lang) {
  const [saved, setSaved] = useState(load);
  const versions = useMemo(() => [BASE_POLICY, ...saved.ledger.map((r) => r.policy)], [saved.ledger]);
  const base = versions.at(-1)!;
  const [draft, setDraft] = useState<Policy>(base);
  const [memo, setMemo] = useState<string | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const [busy, setBusy] = useState(false);
  const [moves, setMoves] = useState<Record<string, Move>>({});
  const [away, setAway] = useState<string | null>(null);
  const [tampered, setTampered] = useState(-1);
  const memoText = memo ?? SAMPLE_MEMO[lang];

  useEffect(() => {
    try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* storage is optional */ }
    void firstTampered(saved.ledger).then(setTampered);
  }, [saved]);

  const { findings, cellCount } = useMemo(() => verify(base, draft, ORG), [base, draft]);
  const impact = useMemo(() => replay(base, draft, ORG, HISTORY.history), [base, draft]);
  const shown = useMemo(
    () => (away ? replay(base, draft, ORG, HISTORY.history, whileAway(ORG, away, draft.deputies?.[away])) : impact),
    [away, base, draft, impact],
  );
  const absences = useMemo(() => absenceTest(draft, ORG, HISTORY.history), [draft]);
  const repairs = useMemo(() => new Map(findings.map((f) => [f.key, repairsFor(f, base, draft, ORG, findings)])), [findings, base, draft]);
  const plan = useMemo(() => planTransitions(versions, draft, ORG, saved.open), [versions, draft, saved.open]);
  const splits = useMemo(() => findSplits(base, draft, "finance", HISTORY.history), [base, draft]);
  const hits = useMemo(
    () => new Map(findings.map((f) => [f.key, HISTORY.history.filter((r) => f.cells.some((c) => inCell(c, r))).length])),
    [findings],
  );

  const act = (...ops: Op[]) => setDraft((d) => applyOps(d, ops));
  const decision = (t: Transition): Move => (t.moveBlocked ? "keep" : (moves[t.request.id] ?? t.advice));

  function take(text: string, proposal: Proposal, by: Reading["by"]) {
    const checked = checkProposal(text, base, proposal);
    setReading({ ...checked, by, memo: text });
    setAway(null);
    setDraft(applyOps(base, checked.ops.map((o) => o.op)));
  }

  async function readMemo() {
    if (!edition.reader) return take(memoText, readMemoLocally(memoText, base), "built-in");
    setBusy(true);
    try {
      take(memoText, await edition.reader.read(memoText, base), "remote");
    } catch {
      take(memoText, readMemoLocally(memoText, base), "offline");
    }
    setBusy(false);
  }

  function readSample() {
    setMemo(null);
    take(SAMPLE_MEMO[lang], readMemoLocally(SAMPLE_MEMO[lang], base), "built-in");
  }

  async function release(approverId: string, note: string) {
    const policy = { ...draft, version: base.version + 1 };
    const ledger = await append(saved.ledger, { policy, note, authorId: AUTHOR, approverId, at: new Date().toISOString() });
    const moved = new Set(plan.filter((p) => !p.same && decision(p) === "move").map((p) => p.request.id));
    setSaved({ ledger, open: saved.open.map((o) => (moved.has(o.id) ? { ...o, policyVersion: policy.version } : o)) });
    setDraft(policy);
    setReading(null);
    setMoves({});
    setAway(null);
  }

  function discard() {
    setDraft(base);
    setReading(null);
    setAway(null);
  }

  function reset() {
    setSaved({ ledger: [], open: HISTORY.open });
    setDraft(BASE_POLICY);
    setReading(null);
    setMoves({});
    setMemo(null);
    setAway(null);
  }

  return {
    lang, t: TEXT[lang], base, draft, setDraft, ledger: saved.ledger, tampered,
    memoText, setMemo, reading, setReading, busy, readMemo, readSample,
    findings, cellCount, repairs, hits, impact, shown, absences, plan, splits,
    fresh: findings.filter((f) => f.isNew).length,
    edited: !samePolicy(base, draft),
    away, setAway, act, decision, setMove: (id: string, m: Move) => setMoves((all) => ({ ...all, [id]: m })),
    release, discard, reset,
  };
}
export type Workbench = ReturnType<typeof useWorkbench>;
