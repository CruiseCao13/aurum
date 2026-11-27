# Reconciliation

Level 1 always requires explicit batch confirmation. Deterministic classification and ready matching run as part of that confirmation. A tentative import has no balance effect. Level 2 permits only owner-approved verified rules. Level 3 would require explicit scope and end-to-end authorization. Levels 2 and 3 do not run in this demo.

| Condition | Accounting and review result |
| --- | --- |
| Identical, stable account/institution bank reference and normalized details | Same event. Add evidence link if the file differs. |
| Same identifier with conflicting fields | Unresolved conflict. Keep prior admitted data. Unrelated valid rows can post. |
| Unique two-sided owned transfer: explicit shared reference, reciprocal counterparties, opposite exact signed amount, same currency, direction and date lag of 0–7 days | Matched. Send and receipt stay on their bank dates. If one side previously entered suspense, add a reclassification instead of reposting the bank change. |
| Payroll and bank receipt share reference, account, currency, exact net, payroll type and date within 7 days | One wage entry with two source links. Payslip alone remains an exception. Work-month projections use the distinct payroll lines. |
| Unknown/refund/unmatched transfer | Known bank delta is posted to suspense after explicit batch confirmation. The shape of selection is transfer awaiting evidence, loan account, expense/income or defer. A dated reclassification can be undone. |
| Reported statement | Opening + journal movement = calculated closing, compared separately against reported closing. Also compare the opening with reconstructed ledger opening. A one-cent discrepancy remains visible. |

Flow IDs, posting groups and source links can represent one-to-many, many-to-one and cross-currency. Automated matching of those shapes and bank refunds beyond the explicitly modeled flow operations remains unimplemented. Date and amount by themselves are insufficient. Stable user-rule editing, bulk exception resolution, provider statement opening acceptance and typed statuses for separately adjudicated suggestions/rejections remain work. The UI shows verified balances, matched event relationships and unresolved exceptions. No generated adjustments reconcile a difference.

`src/finance/reconciliation.ts` does batch confirmation, comparison, classification and reversal. `tests/reconciliation.test.ts` covers cross-batch matching, failed-link handling, replay, missing coverage months, evidence/decision restore, whole-batch reversal and exact statement reconciliation.
