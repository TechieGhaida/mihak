# Rulesight

**Enterprise policy intelligence.** Verify policies. Validate controls. Govern with confidence.

Rulesight verifies a proposed change to a Delegation of Authority before it reaches production. It evaluates every distinct approval scenario within its supported policy model, reports approval deadlocks and mandatory control violations as separate findings, quantifies the operational impact, and recommends only remediations that pass the same verification.

[**Live demonstration**](https://techieghaida.github.io/rulesight/) · [العربية](https://techieghaida.github.io/rulesight/?lang=ar) · [Architecture](docs/architecture.md) · [Decisions](docs/decisions.md) · [Verification](docs/verification.md)

![The live headline: changing a word in the policy re-evaluates every case](docs/overview.png)

> **All data in this repository is synthetic.** The organisation, its people, its authority register, and its 349 purchase requests are invented for demonstration. No figure below was measured at a real company.

## The problem

Approval policies change by memo. A single sentence, such as *"the branch finance manager must approve every purchase above SAR 20,000"*, is configured in the ERP, and its consequences surface weeks later as stalled procurement.

In the fictional reference scenario, that sentence would permanently block **93 of 349** requests, with a different root cause in each branch:

| Branch | Root cause |
|---|---|
| Jeddah | No finance manager is assigned to the branch |
| Dammam | One individual holds both required approval roles |
| Riyadh | The finance manager is also a requester and would approve their own requests |

## Capabilities

| Capability | Description |
|---|---|
| **Exhaustive verification within a stated domain** | Partitions the supported request space into a finite set of equivalence classes and evaluates every one, rather than a sample. Each run states its domain |
| **Independent control framework** | Holds mandatory controls in a separate, versioned file for each organisation. No policy edit or remediation can alter them |
| **Signing authority** | Treats a role as authority for the holder's own branch only. Signing for another branch requires an entry in the authority register. A missing entry is reported as unknown and blocks release |
| **Impact analysis** | Replays twelve months of synthetic requests to measure rerouting, blockage, added lead time, and approver workload |
| **Verified remediation** | Offers a corrective change only if it clears every targeted case, breaks no mandatory control, worsens no other case, and relies only on recorded signing authority |
| **Absence resilience** | Removes approvers one at a time and in pairs, exposes points of failure, and proposes time-bound delegation grants that the control framework permits |
| **In-flight transition planning** | Treats existing signatures as facts and determines whether each open request can stay on its policy version, migrate, or must be signed again |
| **Order-splitting indicators** | Highlights purchases that may have been divided to remain below an approval limit. A pattern to review, not a finding of misconduct |
| **Controlled release** | Blocks release on control violations, new deadlocks, unknown input, or stale evidence, demonstrates the separation of author and approver, and maintains a hash-chained history |
| **Memo interpretation** | Converts plainly worded Arabic or English directives into policy edits, and returns negations, exceptions, and ambiguous wording to a person |

## Who it serves

- **Finance and internal audit:** evidence of whether a policy change satisfies the configured financial controls
- **ERP and business systems teams:** a repeatable gate before configuration reaches production
- **Human resources and operations:** visibility of approval risk during leave, vacancies, and restructuring

## Architecture

```mermaid
flowchart LR
  A[Directive or manual edit] --> B[Draft policy]
  K[Control framework] --> C
  B --> C[Exhaustive verification]
  B --> D[Historical replay]
  B --> E[Absence resilience]
  C --> F[Verified remediation]
  F --> B
  C --> G[Controlled release]
  G --> H[In-flight transition]
```

| Path | Responsibility |
|---|---|
| `policies` | Organisation, control framework, and policy versions, each in its own file |
| `src/engine` | Policy semantics, verification, controls, delegation, replay, and release evidence. Pure TypeScript with no runtime dependencies |
| `src/landing` | Landing page whose figures and diagrams are computed live by the engine |
| `src/brand.ts` | Product name, positioning, and published addresses, held in one place |
| `src/ui` | Bilingual, five-step interface with full right-to-left support |
| `scripts/check.ts` | Command-line policy gate |
| `scripts/mutate.ts` | Mutation check: breaks the engine deliberately and confirms that the tests notice |
| `tests` | Regression, boundary, negative, and property-based tests, with an independent brute-force oracle |

## Getting started

Requires Node.js 22 or later.

```bash
npm install
npm run dev
```

### Policy gate

```bash
npm run check -- policies/proposed.json
```

| Exit code | Meaning |
|---|---|
| 0 | No blocking finding |
| 1 | A new deadlock, or a mandatory control violation |
| 2 | Input that cannot be judged, or evidence that no longer matches |
| 3 | The command itself failed |

`--evidence result.json` records the outcome with a fingerprint of every input. `--confirm result.json` fails if the policy, controls, organisation, date, or engine has changed since.

### Tests

```bash
npm test
```

The engine is compared with an independent oracle that enumerates every order in which people could sign, on tens of thousands of small random scenarios. Property tests confirm that each request behaves identically to the representative of its equivalence class. `npm run mutate` introduces 45 deliberate faults into the engine: 43 are caught, and two are equivalent because a second check covers them. See [Verification](docs/verification.md) for scope, results, and what they do not show. These tests are strong evidence, not a formal proof.

## Scope and limitations

- This is an evaluation edition on synthetic data. It has not been used by, or validated with, a real organisation.
- This edition is not connected to an ERP, and it covers purchase requests only.
- Approver selection at release demonstrates the control. There is no user authentication.
- The hash chain reveals an edited entry. It does not prevent the entire chain from being rebuilt.
- Lead-time figures derive from the median waiting time per role and do not model queueing.
- Verification covers rules of the form *role signs above a fixed amount*, optionally limited to branches or categories. Budgets, conditional rules, inclusive limits, other currencies, and amendments to a submitted request are outside the supported model.
- Results are only as accurate as the organisation file supplied, including its authority register. Rulesight checks that an authority is recorded, not that it was validly granted. Actions taken inside an ERP outside these rules are not observed.
- The included controls are examples written for the fictional organisation. "Control compliance" means agreement with those configured controls. It is not legal or audit advice, and not a statement of compliance with any law, regulation, or standard.
- Mandatory controls have no exception process, so a policy that already violates one cannot be released until the violation is resolved.
- Absence analysis covers single approvers and pairs.

## Editions

This repository contains the **public evaluation edition**: one fictional organisation, computed entirely in the browser. A separate **operational edition**, a server application for one organisation or several, exists and is not published here.

| Capability | Public edition | Operational edition | How it was checked |
|---|---|---|---|
| Verification of every distinct case, controls, repairs, absence analysis | Yes | Yes, with a wider policy model | Independent oracle and mutation tests |
| An organisation of your own, imported from Excel or CSV | No | Yes | Automated tests and a scripted browser run |
| Accounts, permissions, and release by a second person | Shown, not enforced | Enforced | Automated tests, including attempts to bypass them |
| New signing authority counts only after a second person approves it | No | Yes | Automated tests, including attempts to bypass them |
| Signed evidence files and reports in English and Arabic | No | Yes | Automated tests and a scripted browser run |
| Read-only ERPNext connector that compares the ERP workflow with the approved policy | No | Yes | One local ERPNext 16.64.1 site with a synthetic company |
| Single sign-on, committee approval, other ERP systems | No | Planned, not built | Not applicable |

"Checked" means checked within this project. The connector has not been tried on version 15, over HTTPS, or on the system of a real organisation. The operational edition has had no independent security review and is not in production use anywhere.

## Previous name

Rulesight was developed under the working name Mihak. Older commits and the tag `mihak-evaluation-1` keep that name so that the history stays accurate.

## Third-party components

React and three.js are used under the MIT licence. The country outline comes from Natural Earth, which is in the public domain. Mona Sans, Alexandria, and IBM Plex Sans Arabic are used under the SIL Open Font License 1.1.

## Licensing and enquiries

Copyright © 2026 Ghaida Alotaibi. All rights reserved. The source is available for evaluation. Commercial use requires a written agreement. See [LICENSE](LICENSE).

For implementation or partnership enquiries, contact [@TechieGhaida](https://github.com/TechieGhaida).
