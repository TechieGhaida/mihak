# Architecture Decision Records

Each record states the decision, the reasoning, and the cost accepted.

## ADR-1: Assure policy change rather than build another ERP
**Decision.** The product covers one capability: verifying a change to the approval policy before it takes effect.

**Reasoning.** Mainstream ERP platforms already provide configurable approvals, and access-governance suites already simulate changes to user roles. Verifying a change to the *approval policy itself*, together with its effect on live transactions, is much less well served.

**Cost.** The product depends on an ERP for transactional data.

## ADR-2: Exhaustive verification rather than sampling
**Decision.** Every equivalence class of requests is evaluated, not a selection of test cases.

**Reasoning.** The engine only compares an amount with fixed thresholds. Two requests from the same requester, in the same category, and between the same two adjacent thresholds are therefore indistinguishable to the policy. Evaluating one representative per class covers the entire input space. Historical replay alone would miss conditions that have not yet occurred.

**Cost.** The guarantee holds while rules compare against fixed values. A rule such as "above 10% of remaining budget" would require a new partitioning scheme first.

## ADR-3: Monotonic controls by construction
**Decision.** Rules can only add signatures. They have no upper bound.

**Reasoning.** A higher-value request can never require fewer controls than a lower-value one, so that class of misconfiguration cannot be expressed.

**Cost.** "Role A signs small requests *instead of* role B" has to be modelled through branch or category scope.

## ADR-4: Resolve people, not only roles
**Decision.** A route is valid only when real, distinct individuals can perform every step.

**Reasoning.** This is a bounded instance of the Workflow Satisfiability Problem (see [Constraint Expressions and Workflow Satisfiability](https://arxiv.org/abs/1301.3402)). It is hard in the general case. With at most five steps, backtracking search is immediate.

**Cost.** The search would need revisiting for much longer approval chains.

## ADR-5: Interpretation is untrusted, verification is deterministic
**Decision.** Whatever reads the memo only proposes edits. Each edit must quote the memo verbatim, and its amount must appear in the quotation. Otherwise it is rejected and shown to the user.

**Reasoning.** Interpretation of natural language can be wrong. Enforcement of financial controls must not depend on it.

**Cost.** Ambiguous statements are returned to a person instead of being resolved automatically.

## ADR-6: Version pinning for in-flight requests
**Decision.** A request remains on the policy version it started under. The recommended exception is a request that can complete under the new version and has not been signed, or one that was already blocked.

**Reasoning.** Completed approvals are not repeated, and no request is migrated into a dead end.

**Cost.** Several policy versions can be active at once.

## ADR-7: Remediation must pass the same verification
**Decision.** A remediation is offered only if its finding is resolved and no new kind of finding appears.

**Cost.** Some findings have no automatic remediation and need an organisational decision.

## ADR-8: Resilience to a single absence
**Decision.** Each approver is removed in turn, and a deputy is recommended only if they cover every case that worked before.

**Reasoning.** Leave and resignation are routine events that expose single points of failure.

**Cost.** Simultaneous absences are not evaluated. One person may be recommended as deputy for several roles, which is a concentration risk for management to weigh.

## ADR-9: Portable core
**Decision.** The engine is pure TypeScript with no runtime dependencies.

**Reasoning.** The interface, the test suite, and the command-line gate all execute the same code.
