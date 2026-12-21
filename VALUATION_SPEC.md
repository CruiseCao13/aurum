# Valuation policy

Reconstruct the original-currency balance from balanced postings through the stated banking date. Date-only evidence remains date-only. Conversion rounds once per owned account in the target minor unit using an exact integer ratio and half-away-from-zero rounding. Rates have an as-of date, provenance and kind. Actual execution rates belong to the exchange event. Historical, market and confirmed rates enter through the replaceable `RateProvider` and must match the requested date. Missing or unusable rates, ambiguous ownership and outstanding suspense leave the overall result unavailable. Known account facts remain visible.

Wealth includes liabilities with the debit/credit sign and in-transit funds once. Broker components beneath a declared broker aggregate are excluded from the total. Explicit beneficial ownership share is distinct from the holder list. Migrated legacy synthetic accounts retain their prior full reporting scope without inferring a real legal owner. The demo preserves the previous archive UI scope.

Synthetic baseline chart points remain illustrative. After confirming new evidence the UI displays an insufficient-history state until a verified history series is available. A generated valuation timeline never fills missing months. Statement coverage comparison is separate from balances and reports missing whole months. A discrepancy is shown separately from opening or closing values and is never booked automatically. Existing dated local snapshots remain in backups and account history.

Implementation: `journal.ts`, `operations.ts`, `reconciliation.ts`, `main.tsx`. Tested by history, broker, FX and reconciliation tests and the browser evidence flow.

## V0.2.4 statement anchors and historical balances

Explicitly accept an opening only on a confirmed DBS/POSB statement with intact running balances and a reconciled closing. The account may have no undated opening or earlier postings. Every statement row must be represented by an exact linked ledger posting, with no unrelated postings during the period. Acceptance appends an opening-equity event dated one day before the period and links it to the opening evidence. Batch reversal also reverses the anchor. The user cannot accept an anchor before the statement coverage end date.

Historical account balances return a value only inside an independently verified statement period. A month is covered when contiguous validated intervals cover every day. Missing months or uncovered dates show unavailable. A conflicting, reversed or overlapping unsupported statement does not establish coverage. A verified portfolio-wide historical trend remains separate from this account history.

## Round 5 reporting data

The private build uses a time-filtered balance map, excludes synthetic quotes and presents uncertainty if a nonzero original balance needs an unavailable exchange rate. It preserves original-currency account values. Private snapshots record ledger-derived native amounts without demo exchange rates. A missing historical series remains empty. Demo valuation and chart behavior remain covered by browser regression.

## Cross-checks in the incremental workspace

The overview, history and reporting paths use date-matched quotations and exact minor-unit calculations. A quote may value an otherwise idle date. It expires for the following day. An exchange journal must agree with its declared execution rate, source, currencies, clearing accounts and both amounts. In-transit assets count toward book value while remaining outside spendable cash. The original-currency cash bridge shows the change between opening and closing cash, including broker cash and excluding securities. It does not classify the opening capital as income.

Monthly cards and statements project the same income and expense classifications. Realized trading results and investment cash receipts remain distinct from household savings. A book valuation does not claim complete current market value. Independently check broker positions, outstanding liabilities, unresolved movements, and the source and dates of prices and FX before relying on a net worth figure.
