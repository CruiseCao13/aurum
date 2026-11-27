# Private API v1

The Worker in `src/server/worker.ts` serves the private build and authenticates every finance request with Cloudflare Access JWKS. Issuer, audience, expiration, issuance time and a pinned owner subject are required. The edge may renew its session. The browser stores no JWT or financial records in persistent storage. Logout clears state and visits the Access logout endpoint.

| Method and route | Semantics |
| --- | --- |
| GET `/api/v1/state` | Returns `{api:1,revision,state}` plus ETag from the D1 primary. |
| PUT `/api/v1/state` | Validates the full next revision with the existing journal and evidence validators, requires append-only history and atomically commits. |
| POST `/api/v1/migrate` | Validates a supported legacy JSON export and builds missing legacy journal entries. Only revision 0 is eligible. Demo fixture entries and demo FX snapshots are rejected. |
| PUT / GET `/api/v1/files/{sha256}` | Stores or downloads a private content-addressed PDF, PNG or JPEG after validation. PUT requires an existing evidence document and a 256 KiB limit. |
| GET `/api/v1/backup` | Downloads an authenticated, encrypted portable archive. |
| POST `/api/v1/restore` | Validates an encrypted import and restores only into revision 0. The result becomes target revision 1. |

Mutations require the configured exact Origin and `X-Aurum-Intent: write`. Revision writes additionally require a quoted `If-Match` revision and an opaque `Idempotency-Key`. An identical request can be retried with the same key and body. A stale base or key reused with another body returns 409. Clients reread after conflict or uncertain transport outcome before initiating a new financial action. The UI leaves the previous confirmed values visible until it receives acknowledgement. No API responses enter caches.

401 and 403 reject invalid identity or mutation origin. 413, 415 and 422 reject oversized, unsupported or invalid inputs. 429 applies to authenticated buckets of 90 reads, 30 other mutations or four backup downloads per minute. Responses expose a stable error code. Unknown internal failures yield a generic 500. Runtime financial input is bounded to 1.5 MB per state request. The optional browser test uses the actual HTTPS-design API over trusted loopback HTTP, through the real local Worker and the built SPA. It injects a synthetic JWT where the edge normally supplies a signed token.

## Incremental private API v2

Use the Access owner identity and the same mutation-Origin policy. A V2 database and a V1 workspace are mutually exclusive. The database rejects V1 writes after V2 starts and rejects V2 initialization over populated V1 state. V2 writes are append-only. Money remains textual exact integer minor units. Limits apply to each request independently of total history.

| Method and path | Behavior |
| --- | --- |
| GET /api/v2/overview?month=YYYY-MM | Returns the head revision and sequence, chart, exact native balances and monthly totals by currency. |
| POST /api/v2/commands | Accepts bounded `{accounts,events}` with at most 128 of each and at most 256 KiB. Supply quoted `If-Match` and `Idempotency-Key`. An ordinary UI write sends only changes for that transaction. |
| GET /api/v2/events | Optional `account` and `limit` up to 128. Pass both `next` as `before` and the original `through` for the next page. A newer append will not shift existing pages. |
| GET /api/v2/reconciliation | Requires `account`, inclusive `from`, and `to`. Optional `closing` accepts statement minor units and returns the exact difference and match state. |
| POST /api/v2/archives | Creates an authenticated header and returns ID, pinned sequence, part count and completion state. |
| GET /api/v2/archives/{id} | Returns the known part count, pinned sequence and completion status for an existing archive. |
| PUT or GET /api/v2/archives/{id}/{part} | Generate (PUT) or download (GET) a bounded encrypted part. Create parts sequentially. Part 0 is the header. |
| PUT /api/v2/restore/{id}/{part} | In a fresh isolated database, accept the encrypted header at 0, then authenticated parts with current `If-Match` and an idempotency header. Reads are unavailable until the final seal verifies. |
| /api/v2/markets/moomoo/* | Gated status, connect, callback, quote lookup and disconnect. OFF by default. The Access-authenticated OAuth callback GET consumes a one-use state. Other mutations require browser Origin. |

V2 current balances are indexed projections, updated atomically with events and receipts. Date-range reconciliation aggregates indexed daily rows. V2 schema is designed for manual posting and the local scale workload. Existing PDF evidence, transit matching, audited V1 files, account administration and broad V1 import are separate. No cutover of an existing populated V1 workspace occurs. The browser V2 preview uses `build:incremental`, and the V1 private build still uses `build:private`.
