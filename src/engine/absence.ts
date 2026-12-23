import { route } from "./route";
import type { Person, Policy, PurchaseRequest } from "./types";
import { cellsFor, sample } from "./verify";

/**
 * The organisation while someone is away. Their requests still need signing,
 * but they sign nothing. A deputy signs in their name and in their branch.
 */
export function whileAway(org: Person[], personId: string, deputyId?: string): Person[] {
  const away = org.find((p) => p.id === personId);
  if (!away) throw new Error(`Unknown person ${personId}`);
  const rest = org.map((p) => (p.id === personId ? { ...p, roles: [] } : p));
  return deputyId ? [...rest, { id: deputyId, branch: away.branch, roles: away.roles, canRequest: false }] : rest;
}

export interface Absence {
  personId: string;
  /** Last year's requests that would have stopped with nobody covering. */
  stopped: number;
  /** Kinds of request that would stop, whether or not they happened last year. */
  stoppedCells: number;
  /** The deputy named in the policy, if any. */
  deputyId?: string;
  /** Whether that deputy covers every case without breaking separation of duties. */
  covered: boolean;
  /** Everyone who could cover alone, best first. Empty when no single person can. */
  suitable: string[];
}

/** Send each approver away in turn and see what stops. This is workflow resiliency for one absence. */
export function absenceTest(policy: Policy, org: Person[], history: PurchaseRequest[]): Absence[] {
  const working = cellsFor([policy], org).map(sample).filter((r) => route(policy, org, r).outcome === "ok");
  const past = history.filter((r) => route(policy, org, r).outcome === "ok");
  const signatures = new Map<string, number>();
  for (const r of past)
    for (const s of route(policy, org, r).steps) signatures.set(s.personId!, (signatures.get(s.personId!) ?? 0) + 1);

  const approvers = org.filter((p) => p.roles.length > 0);
  return approvers
    .map((person): Absence => {
      const alone = whileAway(org, person.id);
      const stops = working.filter((r) => route(policy, alone, r).outcome !== "ok");
      const covers = (deputyId: string) => {
        const withDeputy = whileAway(org, person.id, deputyId);
        return stops.every((r) => route(policy, withDeputy, r).outcome === "ok");
      };
      const suitable = approvers
        .filter((p) => p.id !== person.id && covers(p.id))
        // Someone in the same branch knows the work; after that, whoever signs least.
        .sort((a, b) =>
          Number(b.branch === person.branch) - Number(a.branch === person.branch) ||
          (signatures.get(a.id) ?? 0) - (signatures.get(b.id) ?? 0))
        .map((p) => p.id);
      const deputyId = policy.deputies?.[person.id];
      return {
        personId: person.id,
        stopped: past.filter((r) => route(policy, alone, r).outcome !== "ok").length,
        stoppedCells: stops.length,
        deputyId,
        covered: stops.length === 0 || (deputyId !== undefined && suitable.includes(deputyId)),
        suitable,
      };
    })
    .filter((a) => a.stoppedCells > 0)
    .sort((a, b) => b.stopped - a.stopped || b.stoppedCells - a.stoppedCells);
}
