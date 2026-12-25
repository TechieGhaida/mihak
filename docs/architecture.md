# Architecture

Rulesight answers one question about a proposed approval policy: what would happen if it took effect? It gives four separate answers and never combines them.

| Answer | Question |
|---|---|
| Feasibility | Can each request reach its final approval? Can the order of signing block it? |
| Control compliance | Could anyone act against a mandatory control? |
| Operational resilience | Does work continue when approvers are absent? |
| Unknown | What could not be judged, and why? |

## Structure

```mermaid
flowchart LR
  O[Organisation] --> V[Validate]
  K[Control framework] --> V
  P[Policy and grants] --> V
  V --> E[Evaluate one request]
  E --> A[Verify all cases]
  A --> R[Remediation]
  E --> S[Absence resilience]
  E --> H[Replay and open requests]
  M[Memo reader] --> Q[Open questions]
  A --> G[Release gate]
  S --> G
  H --> G
  Q --> G
  G --> F[Evidence fingerprint]
  F --> L[Release history]
```

| Module | Responsibility |
|---|---|
| `types.ts` | Data shapes. Roles, branches, and categories are plain identifiers |
| `validate.ts` | Refuses anything the engine would otherwise have to guess about |
| `controls.ts` | The kinds of control the engine can evaluate |
| `authority.ts` | Whether someone may sign for another branch: authorized, not authorized, or unknown |
| `delegation.ts` | Whether a grant is permitted and what it covers |
| `evaluate.ts` | One request: its route, who could sign, and which controls could be broken |
| `verify.ts` | Partitions the supported domain and evaluates every case |
| `repair.ts` | Proposes a change and rejects it unless it holds in every case |
| `replay.ts` | Applies a policy to past requests |
| `resilience.ts` | Removes approvers one at a time and in groups |
| `transitions.ts` | Classifies each open request, with existing signatures as facts |
| `memo.ts` | Decides whether a sentence is fully understood |
| `release.ts` | Gate, evidence, and history |

The engine has no runtime dependencies, reads no files, and holds no organisation. Every function receives its context as an argument.

## Inputs

| File | Holds | Changed by |
|---|---|---|
| `policies/company.json` | Roles in signing order, branches, categories, people, authority register, workflow behaviour, release roles | The organisation |
| `policies/controls.json` | Controls, each with an owner and a level: mandatory or advisory | The control owner |
| `policies/current.json` | The policy in force | Release only |
| `policies/proposed.json` | The change under review | Its author |

### Control kinds

| Kind | Meaning |
|---|---|
| `requester_cannot_approve` | Nobody approves their own request |
| `distinct_approvers` | Nobody signs the same request twice |
| `minimum_approvals` | A minimum number of approvals |
| `required_authority` | A role must sign above an amount, in a given scope |
| `signing_authority` | Signing for another branch needs an entry in the authority register |
| `delegation_limits` | Who may stand in for whom, and for how long |
| `absence_cover` | How many absences the policy must withstand |

An unknown kind, an empty set, or a control set written for another organisation stops the verification. It does not pass silently.

### Signing authority

A role covers the holder's own branch. It says nothing about other branches. The register in `company.json` lists who may sign for which other branches, optionally by category and up to an amount, with the document that grants it.

| Register | Answer | Effect |
|---|---|---|
| An entry covers the branch, category, and amount | authorized | The person can be relied on |
| Entries exist for the role, and none covers this request | not authorized | A control violation if they could sign |
| No entry | unknown | Compliance is unknown and release is blocked |

A deputy has the authority of the person they replace, not their own. The engine checks that an authority is recorded. It cannot check that it was validly granted.

## Verification domain

The supported rule is: *this role signs every request above this amount*, optionally limited to branches or categories. For such rules only four things about a request matter: who asks, the branch, the category, and the range that contains the amount.

The ranges are cut at every threshold in the current policy, the draft, the control framework, the signing authorities, and the delegation limits. A range excludes its lower end and includes its upper end, which matches the strict *above*. Money is compared in minor units, so 20,000.00 and 20,000.01 fall on different sides.

In the reference scenario this gives 6 requesters × 4 categories × 6 ranges = 144 cases. The number belongs to that scenario and changes with the policy.

### Outside the domain

- Budgets, percentages, conditional or time-limited rules, and inclusive limits
- Currencies other than the organisation's own
- Limits on what an individual may approve, except through a grant
- Changes to a request after submission
- Parallel approval, quorum, and committees
- Anything done in an ERP outside these rules

These are refused or reported as unknown where the engine can detect them. An error in the organisation file cannot be detected.

## Remediation

A remediation is offered only if all of the following hold, case by case, over the combined thresholds of the current policy, the draft, and the candidate:

1. Every case behind the finding is clear.
2. No mandatory control is broken in those cases.
3. No other case gains a problem.
4. Every grant in it is permitted.
5. Everyone it relies on from another branch is authorized in the register.

A candidate that needs someone who is not authorized is dropped. One that needs an authority nobody has recorded is shown apart, as unverified, and cannot be applied from the interface.

The search tries a fixed list of candidates. Finding none does not show that none exists.

## Open requests

| Class | Meaning |
|---|---|
| unaffected | The same people could finish it either way |
| keep | It stays on its version |
| move | It can move without repeating a signature |
| reapprove | It can move, but at least one signature must be given again |
| blocked | Neither version can finish it |
| unknown | Its signatures do not fit its version, so it cannot be judged |

## Release gate

| Check | Result when something is found |
|---|---|
| Input the engine cannot interpret | Blocks |
| Memo sentence without an answer | Blocks |
| Rule proposed by an automated reader that nobody confirmed | Blocks |
| Signing authority that is not on record | Blocks |
| Open request that cannot be judged | Blocks |
| Violation of a mandatory control, new or old | Blocks |
| Grant that the controls do not allow | Blocks |
| New deadlock | Blocks |
| Decision that would block an open request | Blocks |
| Deadlock that is already live | Needs a named acceptance |
| Open request that neither version can finish | Needs a named acceptance |
| Violation of an advisory control | Needs a named acceptance |
| Absence without cover | Blocks or needs acceptance, according to the control level |

Approval is bound to a SHA-256 fingerprint of every input and the engine version. The release step repeats the verification. If any input has changed, the approval is stale and is refused.

There is no authentication in this edition, and the history can be rebuilt by anyone who controls the storage. The gate demonstrates the control. It is not a security boundary.

## Testing

| Layer | Purpose |
|---|---|
| Oracle | A separate, deliberately simple implementation that lists every signing order. It shares no logic with the engine |
| Regression | One group for each corrected defect, with small fixtures independent of the reference scenario |
| Boundary and negative | Amounts at, just below, and just above a limit, and malformed input |
| Property-based | Statements that must hold for any generated policy |
| Command line | Exit codes and evidence |

## Extension points

This table describes the public edition. The first three exist in the operational edition, which is not published here. See the editions table in the [README](../README.md#editions).

| Later capability | What is already in place | What this edition lacks |
|---|---|---|
| Several organisations | No shared state in the engine | Storage and isolation |
| Authentication | Author and approver are passed in as identifiers | Verified identity |
| ERP connection | All inputs are plain data and are validated | An adapter that maps a system's configuration |
| Process mining | History keeps who signed | Event times and versions |
