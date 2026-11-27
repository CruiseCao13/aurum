# Aurum ledger specification

## Baseline audit and migration decision

PR #2 at `4190509` uses `core.ts` account openings and signed deltas. `ledger.ts` groups transfers as exactly two same-date, same-currency legs. CSV duplicate checks use visible fields and cannot distinguish two legitimate bank rows with identical date, merchant and amount. `store.ts` validates JSON and replaces a browser-local document, with no database transaction or provider-ID constraint. Historical snapshots contain fixture or captured rates but do not establish statement coverage. Existing tests reproduce the old contract and remain regression tests.

Keep existing releases and version-1 exports. An independently versioned journal migrates legacy opening balances to balanced equity entries, and legacy operations to balanced events. Original IDs and export data remain available. Missing opening dates remain explicitly undated. Do not infer bank references, settlement dates, ownership or source links. New provider data must use the new journal ingestion path. Use BigInt minor units as decimal strings in persistence and fixed exact ratios for rates. Preserve distinct transaction, posting, value and settlement dates.

Operations are appended atomically. Posting and replay use the same invariant validation. The PWA uses one synthetic demo document while local SQLite integration tests exercise transaction rollback and uniqueness. Production storage and authorization are separate gates.
