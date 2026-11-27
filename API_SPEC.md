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
