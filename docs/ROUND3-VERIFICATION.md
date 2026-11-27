# Round 3 verification

Base is PR #2 at `4190509`. Staged rollback commits are `9bfb112` audit, `9fb16a0` V0.2.1 journal, `ebae45a` V0.2.2 structured evidence, and `74a359c` V0.2.3 matcher. The current build is `0.2.3-alpha.1`.

| Requested business case | Evidence |
| --- | --- |
| 1–2. One wage despite two records, work-month OT | Normalized synthetic bank and payslip fixtures. Test joins two evidence links to one bank posting. Separate test sums historical work months and paid month. |
| 3–5. Savings, onward broker funding and refunds | Exact journal tests preserve net worth through linked settlement, partial brokerage arrival and return. |
| 6–8. SGD/CNY FX, cross-day delay, fee and difference | Domain test verifies dated in-transit amounts, execution metadata, fee and variance. Automatic bank-side FX matching and a dedicated FX form remain open. |
| 9. Renamed duplicate PDF | SHA-256 regression verifies byte-identical files are processed once. |
| 10–11. Identical purchases and two-sided transfer across files | Independent bank reference tests retain purchases and match separately imported opposing records. |
| 12. PDF, CSV and screenshot equivalence | **Partial.** All three synthetic artifacts exist and are recognized. PDF/image are metadata only. Only normalized CSV overlaps reconcile to one event. No proof of PDF/image extraction or three-way automatic matching. |
| 13–14. Cross-month banking dates and unknown purpose | Posted vs transaction date preserved. Cross-month arrival, suspense and withheld total tested; no implied expense. |
| 15–17. Private debt lifecycle, interest, broker equity | Principal tests cover lending, borrowing, partial recovery and closure. Interest posts to its own income account. Test suppresses broker components when an aggregate is authoritative. |
| 18–19. Missing rate and coverage | The historical quote test rejects a later market date. Coverage test reports missing months. Browser checks the no-trend state after structured import. A verified historical trend series remains future work. |
| 20–23. Corrections, replay, retry and restore | Original event stays after reversal. SQLite failure rolls back the batch. Evidence hash retries preserve state. Backup round trip retains journal, evidence links, batch and decision. |
| 24–26. Exact bank totals, independent verified records, migration | Sample SGD statement verifies 45,227.19, compares a one-cent discrepancy separately, and does not book it. Unrelated interest survives conflicting evidence. Old alpha format migrates to balanced events and survives SQLite reopen. |

## Executed checks

Cloud Linux, Node 24.22.3, Chromium 156.0.8078.79 and Linux WebKit 27.2. Use `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`. For browsers, run `CHROMIUM_PATH=/usr/bin/chromium AURUM_WEBKIT=1 WEBKIT_PATH=… npm run test:e2e`. The original 14 unit/integration tests and 36 browser project runs remain in the suites. Temporary SQLite files are created and removed by the tests.

- 27 unit/integration tests passed, including 40 deterministic transfer split cases within the property regression.
- Full Chromium desktop, Chromium mobile viewport and Linux WebKit mobile viewport run passed all 39 cases in 50.8 seconds. Desktop 1440×1000 and mobile 390×844. The test opens the live production build, confirms an actual upload, classifies suspense, reloads, rejects a reupload and opens source row R5 in the matching account.
- 8 mobile viewport screenshots were rendered, four per browser, using Chinese locale and synthetic data. Captures illustrate the pending batch, choices, withheld total and statement/source detail. Actual iPhone hardware and standalone installation were not exercised.
- Production HTML runs internally on port 3000. The configured Cloud portal has no external HTTPS URL. No external resource, real banking data or account authorization was used.

[Mobile captures](round3/screenshots) · [Unit log](round3/unit-tests.txt) · [Browser log](round3/browser-tests.txt) · [Private deployment](PREVIEW.md)
