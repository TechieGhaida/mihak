import { ORG, route, type Finding, type Policy } from "../engine";
import { num, type Text } from "./text";

/** The path one example request takes, up to the seat where it breaks. */
export function Chain({ f, policy, t }: { f: Finding; policy: Policy; t: Text }) {
  const steps = route(policy, ORG, f.example).steps.map((s) => s.role);
  const broken = f.role ? steps.indexOf(f.role) : -1;
  const why = { no_approver: t.seat.nobody, self_only: t.seat.self, same_person: t.seat.again, unguarded: t.seat.skipped }[f.kind];
  const stops = f.outcome === "stuck";
  return (
    <ol className="chain">
      <li className="seat"><i /><b>{t.requester}</b><span>{num(f.example.amount)} {t.sar}</span></li>
      {steps.length === 0 && <li className="seat broken"><i /><b>{why}</b></li>}
      {steps.map((role, i) => (
        <li key={role} className={i === broken ? `seat broken ${f.kind}` : broken >= 0 && i > broken && stops ? "seat unreached" : "seat"}>
          <i /><b>{t.role[role]}</b>{i === broken && <span>{why}</span>}
        </li>
      ))}
      <li className={stops ? "seat unreached end" : "seat end"}><i /><b>{t.ordered}</b></li>
    </ol>
  );
}
