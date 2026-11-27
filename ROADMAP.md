# Aurum roadmap

| Stage | Scope | Status |
| --- | --- | --- |
| A · V0.1 preview | Reproduce original build, provide private deployment paths and a portable artifact | Cloud service verified internally. External HTTPS is pending portal URL or owner-approved hosting and identity |
| B · Brand and primary screens | Three candidates, neutral palettes, stronger Overview and grouped Assets | Implemented, Meridian is provisional pending owner review |
| C · V0.1.1 | Quick capture, investment market view, settings and component polish | Implemented as an independent rollback point |
| D · V0.2 alpha.1 | Canonical local ledger operations, dated adjustments, snapshots, CSV review, backup and restore | Implemented for synthetic data |
| V0.2 next | Durable private API/database, transactional and idempotent posting, passkey/MFA-backed sessions, encrypted restore drill, wider reconciliation/import | Separate milestone after demo acceptance and service authorization |
| V0.3 | Verified read-only broker interfaces, licensed quotes/FX, optional assisted extraction | Independent eligibility, permission, privacy and cost review |
| V1.0 | Private release and cross-device use | Requires owner experience acceptance, real iPhone/Safari, access controls and disaster recovery verification |

Next decisions after the interactive demo opens: compare the three identity variants on the owner’s device, time a common income/expense entry, validate balance workflows against synthetic scenarios, and choose a long-lived private deployment only when its access and cost are acceptable.

## Round 3 delivery and next steps

- V0.2.1 core: original-currency journal, append/replay, staged multi-currency movements, precision, legacy migration and tested local SQLite adapter.
- V0.2.2 structured slice: normalized CSV, payroll and statement metadata, SHA-256 inventory, progress and Level 1 batches. Native provider adapters, PDF/Excel/OCR and encrypted originals remain open.
- V0.2.3 alpha slice: strong two-sided transfer/payroll evidence, suspense choices, retry and reversals, statement differences and traceable account history. Ambiguous complex matching, verified historical wealth reconstruction and approved reusable rules remain open.
- Next: prioritized synthetic fixtures for one native DBS/POSB PDF parser, overlap with normalized CSV plus a separately reviewed image extraction, statement opening anchors and signed documentary coverage. Then add automated multi-leg suggestions with audit and user-approved rules before considering private durable hosted storage.

## Round 4

V0.2.4 adds text-PDF adapters for the independently tested DBS/POSB, OCBC and SMRT layouts, local screenshot observations, trusted account opening and coverage, grouped transfer matching and Level 1 review rules. Next, expand the synthetic layout corpus, add Tiger/Moomoo when adequate samples exist, and measure provider coverage before security acceptance and real data import.

## Round 5 follow-through

1. Await owner authorization for isolated Cloudflare D1, private R2 and Access audience verification. Exercise real hosted limits, concurrency, reload and an independent encrypted restore on synthetic data.
2. Add smaller journal commands, paginated queries, bounded streaming archive and retention rehearsal before approving full historical migrations. Run 1K, 10K and 100K hosted workload targets without changing the deployed branch.
3. Extend the synthetic import corpus, document identity-field minimization and run iPhone Safari/PWA safety tests before any controlled real statements.
4. After official and owner validation, wire Moomoo quote-only consent and refresh, then assess separate read-only account sync. Keep the core shared for future iOS clients. See [iOS roadmap](IOS_ROADMAP.md).
