# Architecture Decision Records

Each record states the decision, the reasoning, and the cost accepted.

## ADR-1: Assure policy change rather than build another ERP
**Decision.** The product covers one capability: verifying a change to the approval policy before it takes effect.

**Reasoning.** Mainstream ERP platforms already provide configurable approvals, and access-governance suites already simulate changes to user roles. Verifying a change to the *approval policy itself*, together with its effect on live transactions, is much less well served.

**Cost.** The product depends on an ERP for transactional data.

## ADR-2: Exhaustive verification within a stated domain
**Decision.** Every equivalence class of the supported request space is evaluated, not a selection of test cases. Each result carries its domain.

**Reasoning.** The engine only compares an amount with fixed thresholds. Two requests from the same requester, in the same category, and between the same two adjacent thresholds are therefore indistinguishable to the policy. The thresholds are taken from the current policy, the draft, the control framework, and the delegation limits, so one representative per class covers the supported space. Historical replay alone would miss conditions that have not yet occurred.

**Cost.** This holds only while rules compare against fixed values. A rule such as "above 10% of remaining budget" would require a new partitioning scheme first. Unsupported input is reported as unknown, never as safe.

## ADR-3: Monotonic controls by construction
**Decision.** Rules can only add signatures. They have no upper bound.

**Reasoning.** Within one branch and category, a higher-value request can never require fewer roles than a lower-value one, so that class of misconfiguration cannot be expressed.

**Cost.** "Role A signs small requests *instead of* role B" has to be modelled through branch or category scope.

## ADR-4: Resolve people, not only roles
**Decision.** A route is valid only when real, distinct individuals can perform every step.

**Reasoning.** This is a bounded instance of the Workflow Satisfiability Problem (see [Constraint Expressions and Workflow Satisfiability](https://arxiv.org/abs/1301.3402)). It is hard in the general case. With at most five steps, backtracking search is immediate.

**Cost.** The search would need revisiting for much longer approval chains.

## ADR-5: Interpretation is untrusted, verification is deterministic
**Decision.** Whatever reads the memo only proposes edits. Each edit must quote the memo verbatim, and the engine must independently account for the role, operator, amount, and scope in the whole sentence. Negations, exceptions, conditions, and unrecognised words become open questions, and an open question blocks release.

**Reasoning.** Interpretation of natural language can be wrong. Enforcement of financial controls must not depend on it.

**Cost.** Ambiguous statements are returned to a person instead of being resolved automatically.

## ADR-6: Version pinning for in-flight requests
**Decision.** A request remains on the policy version it started under. Signatures already given, including who gave them, are fixed facts. A request is moved only if it can still complete under the new version, and moving is recommended only when nothing has been signed or the old version cannot complete it.

**Reasoning.** Completed approvals are not repeated, and no request is migrated into a dead end.

**Cost.** Several policy versions can be active at once.

## ADR-7: Remediation must pass the same verification
**Decision.** A remediation is offered only if every targeted case is clear, no mandatory control is violated in those cases, and no other case gains a problem. Cases are compared one by one, over the thresholds of the current policy, the draft, and the remediation.

**Reasoning.** An earlier version tested one amount per finding and compared findings by group. A remediation could pass while part of the group remained broken.

**Cost.** Some findings have no automatic remediation and need an organisational decision.

## ADR-8: Resilience to absence
**Decision.** Approvers are removed one at a time and in pairs, including absent deputies. A deputy is recommended only if the delegation control permits the grant and every case that worked before still does.

**Reasoning.** Leave and resignation are routine events that expose single points of failure.

**Cost.** Larger groups are examined only when a control asks for them. One person may be recommended as deputy for several roles, which is a concentration risk for management to weigh.

## ADR-9: Portable core
**Decision.** The engine is pure TypeScript with no runtime dependencies.

**Reasoning.** The interface, the test suite, and the command-line gate all execute the same code.

## ADR-10: Controls live outside the policy
**Decision.** Mandatory controls are held in a separate, versioned file for each organisation. A policy file that contains controls is refused, and no edit operation can reach them.

**Reasoning.** If the rules used to judge a policy are part of the policy, weakening them makes the policy look better. The policy may still state what the workflow system enforces at run time. Turning that enforcement off is reported as a violation wherever someone could misuse it.

**Cost.** A legitimate change to a control is a separate decision. Approved exceptions are not supported yet.

## ADR-11: Separate answers, no overall score
**Decision.** Feasibility, control compliance, resilience, and unknown conditions are reported separately, in the interface, the command line, and the release gate.

**Reasoning.** A policy can let every request finish and still permit self-approval. One indicator would hide one of the two.

**Cost.** The user reads several lines instead of one colour.

## ADR-12: Consider what people could do, not only the best case
**Decision.** Every order in which eligible people could sign is explored. A route that can finish but can also reach a dead end is reported as such.

**Reasoning.** Most workflow systems let any eligible person claim a step. A valid assignment may exist and still not be the one that occurs.

**Cost.** The search is bounded. If the bound is reached, the case is unknown.

## ADR-13: Delegation is a grant, not a copied role
**Decision.** A grant names the delegator, delegate, role, scope, amount limit, dates, approval, and revocation. The delegate keeps their own identity.

**Reasoning.** Copying the absent person's roles would give authority nobody approved, and would let one individual sign twice as two people.

**Cost.** Signatures do not carry a date yet, so a signature that relied on a grant which has since expired is reported as unknown.

## ADR-14: Release depends on evidence
**Decision.** Approval is bound to a SHA-256 fingerprint of the organisation, controls, policies, history, open requests, decisions, memo answers, date, and engine version. The release step repeats the verification and refuses if anything differs.

**Reasoning.** A result is only valid for what it was computed from.

**Cost.** Any change, even an unrelated one, requires a new verification.

## ADR-15: The organisation is data
**Decision.** Roles, signing order, branches, categories, people, and vocabulary come from a file that is passed to every engine function. The engine holds no organisation of its own.

**Reasoning.** This keeps several organisations, a database, or an ERP adapter possible without changing the engine.

**Cost.** Every input has to be validated, because an identifier can no longer be checked at compile time.

## ADR-16: A role is not authority outside its branch
**Decision.** Signing for another branch needs an entry in the authority register. A missing entry is unknown, never assumed. A remediation that depends on it is not presented as verified.

**Reasoning.** Allowing any finance manager to sign for any branch would clear a deadlock by giving authority nobody approved.

**Cost.** Organisations have to maintain the register, and an incomplete one blocks release until it is completed.

## ADR-17: The landing page is computed, not illustrated
**Decision.** The headline of the page is an editable policy rule. Every figure and diagram comes from the engine in the visitor's browser. The map behind the headline shows the same results: each ball is one replayed request, it travels through the branches of its actual signers, and it stays on the pile above its city if it cannot finish.

**Reasoning.** A page about verification should not ask to be believed. A visitor can change the rule and watch the result change.

**Cost.** The page depends on the engine, so a change to the example company changes the page. Test results quoted there are typed by hand and must be updated with `docs/verification.md`. The map needs a 3D library of about 143 kB compressed. It loads after the page, and the page works without it. Visitors who ask for reduced motion see a still map.

## ADR-18: One file holds the product name
**Decision.** The interface reads its name, positioning, and links from `src/brand.ts`. The mark is a ring, the policy, with one gap in it and a case passing through.

**Reasoning.** A name can change for legal or commercial reasons without touching the engine or its evidence.

**Cost.** The page description in `index.html` and the documents are static text and still have to be edited separately.
