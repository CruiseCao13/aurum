# Valuation policy

Reconstruct the original-currency balance from balanced postings through the stated banking date. Date-only evidence remains date-only. Conversion rounds once per owned account in the target minor unit using an exact integer ratio and half-away-from-zero rounding. Rates have an as-of date, provenance and kind. Actual execution rates belong to the exchange event. Historical, market and confirmed rates enter through the replaceable `RateProvider` and must match the requested date. Missing or unusable rates, ambiguous ownership and outstanding suspense leave the overall result unavailable. Known account facts remain visible.

Wealth includes liabilities with the debit/credit sign and in-transit funds once. Broker components beneath a declared broker aggregate are excluded from the total. Explicit beneficial ownership share is distinct from the holder list. Migrated legacy synthetic accounts retain their prior full reporting scope without inferring a real legal owner. The demo preserves the previous archive UI scope.

Synthetic baseline chart points remain illustrative. After confirming new evidence the UI displays an insufficient-history state until a verified history series is available. A generated valuation timeline never fills missing months. Statement coverage comparison is separate from balances and reports missing whole months. A discrepancy is shown separately from opening or closing values and is never booked automatically. Existing dated local snapshots remain in backups and account history.

Implementation: `journal.ts`, `operations.ts`, `reconciliation.ts`, `main.tsx`. Tested by history, broker, FX and reconciliation tests and the browser evidence flow.
