# Mihak · محك

**Policy change assurance for ERP approval workflows.**

Mihak verifies a proposed change to a Delegation of Authority against every possible purchase request before it reaches production. It identifies approval deadlocks and Segregation of Duties conflicts, quantifies the operational impact, and recommends remediations that have passed the same verification.

[**Live demonstration**](https://techieghaida.github.io/mihak/) · [العربية](https://techieghaida.github.io/mihak/?lang=ar) · [Architecture decisions](docs/decisions.md)

![A proposed policy change, with blocked requests shown in red](docs/overview.png)

## The problem

Approval policies change by memo. A single sentence, such as *"the branch finance manager must approve every purchase above SAR 20,000"*, is configured in the ERP, and its consequences surface weeks later as stalled procurement.

In the reference scenario, that sentence would have permanently blocked **93 of 349** requests, with a different root cause in each branch:

| Branch | Root cause |
|---|---|
| Jubail | No finance manager is assigned to the branch |
| Al-Ahsa | One individual holds both required approval roles |
| Dammam | The finance manager is also a requester and would approve their own requests |

## Capabilities

| Capability | Description |
|---|---|
| **Exhaustive verification** | Partitions all requests into a finite set of equivalence classes and evaluates every one, rather than a sample |
| **Impact analysis** | Replays twelve months of requests to measure rerouting, blockage, added lead time, and approver workload |
| **Verified remediation** | Recommends corrective changes only after re-verifying the complete policy |
| **Absence resilience** | Removes each approver in turn, exposes single points of failure, and recommends deputies who preserve Segregation of Duties |
| **In-flight transition planning** | Determines, for each open request, whether it should stay on its policy version or migrate |
| **Order-splitting indicators** | Highlights purchases that appear to have been divided to remain below an approval limit |
| **Controlled release** | Prevents release while new findings remain, separates author from approver, and maintains a hash-chained history |
| **Memo interpretation** | Converts plainly worded Arabic or English directives into policy edits, each traceable to its source text |

## Who it serves

- **Finance and internal audit:** evidence that a policy change preserves financial controls
- **ERP and business systems teams:** a repeatable gate before configuration reaches production
- **Human resources and operations:** visibility of approval risk during leave, vacancies, and restructuring

## Architecture

```mermaid
flowchart LR
  A[Directive or manual edit] --> B[Draft policy]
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
| `src/engine` | Policy semantics, verification, replay, and remediation. Pure TypeScript with no runtime dependencies |
| `src/scene` | Real-time 3D narrative on the landing page, rendered from verification results |
| `src/ui` | Bilingual, five-step interface with full right-to-left support |
| `scripts/check.ts` | Command-line policy gate |
| `tests` | Scenario and property-based tests |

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

The command exits with a non-zero status when a proposed policy introduces a finding that the current policy does not have, which allows a delivery pipeline to reject the change.

### Tests

```bash
npm test
```

The principal property test generates 300 random policies and 18,000 random requests, and confirms that every request behaves identically to the representative of its equivalence class.

## Scope and limitations

- This is an evaluation edition. The organisation, its employees, and all transactions are synthetic.
- It is not connected to a live ERP, and it covers purchase requests only.
- Approver selection at release demonstrates the control. There is no user authentication.
- The hash chain reveals an edited entry. It does not prevent the entire chain from being rebuilt.
- Lead-time figures derive from the median waiting time per role and do not model queueing.
- Absence analysis considers one absence at a time.

## Third-party components

React and three.js are used under the MIT licence. Familjen Grotesk, Kufam, and IBM Plex Sans Arabic are used under the SIL Open Font License 1.1.

## Licensing and enquiries

Copyright © 2026 Ghaida Alotaibi. All rights reserved. The source is available for evaluation. Commercial use requires a written agreement. See [LICENSE](LICENSE).

For implementation or partnership enquiries, contact [@TechieGhaida](https://github.com/TechieGhaida).
