import type { ComponentType } from "react";
import type { Company, Context, Op, Policy, Proposal, PurchaseRequest } from "./engine";
import type { Lang } from "./ui/text";

export interface PanelProps {
  base: Policy;
  draft: Policy;
  ctx: Context;
  history: PurchaseRequest[];
  lang: Lang;
  act: (...ops: Op[]) => void;
}

/** Extension points. An edition may plug in its own memo reader and workload tools. */
export interface Edition {
  reader?: { read: (memo: string, policy: Policy, company: Company) => Promise<Proposal>; label: Record<Lang, string>; offline: Record<Lang, string> };
  WorkloadPanel?: ComponentType<PanelProps>;
}
