import { evaluate, type Context, type Finding, type Policy } from "../engine";
import { num, type Text } from "./text";

/** The path one example request takes, up to the seat where something is wrong. */
export function Chain({ f, policy, ctx, t }: { f: Finding; policy: Policy; ctx: Context; t: Text }) {
  const steps = evaluate(policy, ctx, f.example).steps.map((s) => s.role);
  const absent = f.kind === "missing_authority" && f.role ? f.role : null;
  const seats = absent ? [...steps, absent].sort((a, b) => ctx.company.roles.findIndex((r) => r.id === a) - ctx.company.roles.findIndex((r) => r.id === b)) : steps;
  const broken = f.role ? seats.indexOf(f.role) : -1;
  const why = {
    no_approver: t.seat.nobody, self_only: t.seat.self, same_person: t.seat.again, dead_end: t.seat.maybe,
    self_approval: t.seat.self, repeated_approver: t.seat.again, missing_authority: t.seat.missing, too_few_approvals: t.seat.skipped,
    unauthorized_signer: t.seat.outside, unverified_authority: t.seat.outside,
  }[f.kind];
  const look = { self_approval: "self_only", repeated_approver: "same_person", missing_authority: "no_approver", dead_end: "no_approver", unauthorized_signer: "self_only", unverified_authority: "no_approver" }[f.kind as string] ?? f.kind;
  const stops = f.dimension === "feasibility";
  return (
    <ol className="chain">
      <li className="seat"><i /><b>{t.requester}</b><span>{num(f.example.amount)} {t.sar}</span></li>
      {seats.length === 0 && <li className="seat broken"><i /><b>{why}</b></li>}
      {seats.map((role, i) => (
        <li key={role} className={i === broken ? `seat broken ${look}` : broken >= 0 && i > broken && stops ? "seat unreached" : "seat"}>
          <i /><b>{t.role[role]}</b>{i === broken && <span>{why}</span>}
        </li>
      ))}
      <li className={stops ? "seat unreached end" : "seat end"}><i /><b>{t.ordered}</b></li>
    </ol>
  );
}
