# P0 database decision

Baseline 0093951 remains the live static demo. Its localStorage document and repeated browser journal replay are not a production backend. Use a Worker modular monolith with a D1 repository for repeatable local testing and a separately approved remote environment. Put original immutable encrypted attachments in private R2. Keep Cloudflare Access at the edge and verify its JWT and the owner's immutable subject in the Worker. PostgreSQL remains a candidate if volume or CPU limits exceed the D1 design. R2 is not a ledger.

Use one authoritative, validated revisioned snapshot for interoperability with the existing app plus normalized append-only journal accounts, events, postings and source keys. Exact financial units use canonical decimal TEXT. D1 executes writes in `batch()`, with a revision guard and request receipt in the transaction. The alpha state API is deliberately bounded by its snapshot and validation costs. Incremental commands and paginated projections are future requirements for a 100,000-entry responsive cloud deployment.

Remote resources, Access configuration, application key provisioning and real inputs require separate owner approval. Wrangler's local D1/R2 and Worker runtime prove adapter semantics only. A remote staging transaction and restore exercise is required before production approval. See the source links for the quota and cost assumptions.

[Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) · [D1 API](https://developers.cloudflare.com/d1/worker-api/d1-database/) · [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) · [R2 pricing](https://developers.cloudflare.com/r2/pricing/)

## Persistence and quota assumptions

As reviewed in November 2026, Cloudflare documents Workers Free at 100,000 requests/day and 10 ms CPU per invocation. D1 Free has 5 million rows read and 100,000 rows written/day, 500 MB per database and 5 GB total. The per-row and bound-value ceiling of 2 MB drives the 1.5 MB alpha guard. D1 transaction validation covers prepared statements and `D1DatabaseSession.batch()`, with a trigger that compares the expected and current revision inside the transaction. A higher-volume relational engine such as PostgreSQL would add native numeric precision and row transactions, but also hosting, connection management, backups and cost. It remains a migration target using the portable records and standard SQL schema.

R2 Standard's published free allowance is 10 GB-month storage, 1 million Class A and 10 million Class B operations per month. R2 usage beyond allowances may be billed. For example, 100 MB of stored documents plus fourteen 8 MB backup payloads would be about 0.21 GB of retained objects before other overhead. Worker CPU, per-request file caps and archive streaming can limit usage long before storage quotas. Market subscriptions, OCR and Apple distribution have independent cost gates. No actual usage or production pricing commitment is implied.

## Round 6 incremental model

Migration 0002 introduces a disjoint V2 append path. The latest sequence and revision are in `ledger_head`. Global event identity, provider source identity, request receipts and account-id plus sequence indices are stored transactionally. The compare-and-swap trigger guards both the revision and the restore mode. The same batch advances sequence, holds activity indices and updates account totals, daily balance movement and monthly income, expense and investment cash flow. Financial arithmetic stays in BigInt and exact decimal strings. The read plan touches only indexed accounts/date ranges or requested activity pages. The document imports and existing V1 store still work in their compatibility deployment. A populated V1 workspace requires a tested migration before using V2. Do not edit or overwrite the V1 data for this transition.

`LedgerPort` and `LedgerStorage` keep the public client contract and local persistence boundary separate. The isolated SQLite adapter and a portable restore utility consume the same schema and verification chain. The Worker must use the D1 primary for writes and coherent views. Local simulation does not measure hosted runtime limits. See [staging](docs/ROUND6-STAGING.md) and [portability](docs/PLATFORM_PORTABILITY.md).

## Round 7 evidence and migration

Migration 0004 places the document metadata, original-file index and legacy snapshot provenance beside the incremental journal. A validated source import commits its receipt and new postings with the evidence reference and updates indexed balances. The ledger validates transit against exact daily movement so an out-of-order financial import cannot create an unfunded transit balance. A quarantined restore may contain an incomplete intermediate sequence and checks the complete transit history before switching to readable.

Encrypted V1 migration requires an empty V2 target. Legacy historical fields remain available as provenance and backed up independently of canonical postings. Ordinary reads continue using projections. Reconciliation and historical reporting read bounded independent evidence and date contexts, with explicit capacity limits before production. [Fund movement and server contract](API_SPEC.md)
