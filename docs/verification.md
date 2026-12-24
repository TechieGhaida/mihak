# How Rulesight is tested

The engine decides whether a policy change is safe, so most of the effort went into finding out when it is wrong. Everything below can be repeated from this repository. All companies and requests are synthetic.

| Check | Scope | Result | Repeat with |
|---|---|---|---|
| Independent oracle | 74,206 random requests in 1,500 generated companies | No disagreement | `npm test` |
| Findings and repairs | 500 generated companies, every distinct case, 575 verified repairs | Findings match the oracle. No repair missed its problem or made a case worse | `npm test` |
| Mutation check | 45 deliberate faults in the engine | 43 caught, 2 equivalent | `npm run mutate` |
| Policy gate | The policy in force and the example proposal | Accepts the first, rejects the second | `npm run check -- policies/proposed.json` |

## The oracle

[`tests/oracle.ts`](../tests/oracle.ts) is a second implementation of the same rules. It shares no evaluation code with the engine and uses no shortcut: it tries every order in which people could sign. That is slow, so the generated companies are small. The random seeds are fixed, so each run judges the same requests.

An oracle written by the same author can repeat a misunderstanding. The regression tests therefore also hold cases worked out by hand.

## Why the engine can check every case

Two amounts are treated alike when no limit in the policy or the controls lies between them. Amounts therefore fall into a finite number of ranges. One request is checked for each combination of requester, category, and range. A property test confirms that other amounts in the same range get the same answer.

This holds for rules of the form *role signs above a fixed amount*, limited to branches or categories. It says nothing about rules outside that model.

## The mutation check

`scripts/mutate.ts` breaks the engine one line at a time and runs the tests against each broken copy. A fault that no test notices is a gap. Earlier runs found such gaps, and each one led to a new test.

Two faults change no result, because a second check repeats the first:

- **Skipping the input check on a repaired policy.** Repairs only reuse values that were already validated, so a repaired policy cannot be invalid.
- **Skipping the early fingerprint comparison at release.** The full evidence record is compared again two lines later and refuses for the same reason.

## What this does not show

These checks are strong evidence, not a formal proof. They do not show that a configured control is the right one, that an authority was validly granted, or that an ERP will run the policy the same way.
