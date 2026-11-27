# P0 database decision

Baseline 0093951 remains the live static demo. Its localStorage document and repeated browser journal replay are not a production backend. Use a Worker modular monolith with a D1 repository for repeatable local testing and a separately approved remote environment. Put original immutable encrypted attachments in private R2. Keep Cloudflare Access at the edge and verify its JWT and the owner's immutable subject in the Worker. PostgreSQL remains a candidate if volume or CPU limits exceed the D1 design. R2 is not a ledger.

Use one authoritative, validated revisioned snapshot for interoperability with the existing app plus normalized append-only journal accounts, events, postings and source keys. Exact financial units use canonical decimal TEXT. D1 executes writes in `batch()`, with a revision guard and request receipt in the transaction. The alpha state API is deliberately bounded by its snapshot and validation costs. Incremental commands and paginated projections are future requirements for a 100,000-entry responsive cloud deployment.

Remote resources, Access configuration, application key provisioning and real inputs require separate owner approval. Wrangler's local D1/R2 and Worker runtime prove adapter semantics only. A remote staging transaction and restore exercise is required before production approval. See the source links for the quota and cost assumptions.

[Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) · [D1 API](https://developers.cloudflare.com/d1/worker-api/d1-database/) · [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) · [R2 pricing](https://developers.cloudflare.com/r2/pricing/)
