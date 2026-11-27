# Aurum security

## Current demo boundary

Use synthetic records only. The demo entry button marks a browser session and does not authenticate an identity. Demo data and feedback are saved in that origin's localStorage, and JSON backup files are unencrypted. The service worker caches only the listed app shell and static assets. There are no outbound quote, bank, broker, AI or tracking calls. File parsing and backup validation run in the browser.

CSV is bounded to the documented structure, 250 rows and 256 KiB, with no HTML interpretation or formulas executed. The preview confirms the entire batch before one local write. Backup restore checks shape, dates, accounts, transfer pairs, reversals and snapshot references, then asks before replacing local state. Failed files or writes preserve the prior data. The application detects a previous write from another tab before saving. Truly concurrent editing is unsupported. Only the latest posting is reversible. Balance snapshots are immutable readings; a later reversal does not rewrite them.

Report issues to the repository owner through a private channel without attaching private financial records.

## Production design gate

- Keep the PWA and private API same-origin over HTTPS. Use an established OIDC identity provider with passkey or MFA, one allowlisted immutable subject, and disabled public signup. Review the deployment and provider cost with the owner. Validate issuer, audience, state/nonce and PKCE on the server. Use a revocable server session with short lifetime, rotation, and Secure, HttpOnly, SameSite cookies. Check authorization on every endpoint and mutation. Disable caching of all user data.
- Use a private SQLite database for a single application instance, with durable storage, restrictive file permissions, transactional migrations, foreign keys, atomic posting groups and persisted idempotency keys. If deployment demands multiple writers or devices, review private PostgreSQL before increasing operational complexity. Only a server process can access the database.
- Preserve original currency, immutable posting events, explicit valuation dates and FX source. Use compensating records for corrections. Keep atomic review/commit and rollback against import and backup failures.
- Before using real data, test session revocation, unauthorized object access, cross-origin mutation rejection, no-store behavior, independent encrypted backup and restore on a clean instance. Document key storage and database restore separately from app code. Only authorized, independently verified read-only market interfaces can be considered. Avoid bank login data, full card numbers and brokerage credentials.
- Choose real-data offline behavior deliberately. Default to caching static shell only. Do not store unencrypted financial records in browser persistence. AI extraction remains opt-in, reviewed and unable to post.

The current branch includes the local synthetic-data slice. Identity, production API/database and encrypted restore remain development work.

## Round 3 preview boundary

The Level 1 PWA remains a synthetic-only browser demo. Evidence bytes are hashed locally and discarded after parsing. Browser storage and backups retain normalized evidence, file names and hashes in plaintext. Use fictitious institution, account and transaction IDs only. Unsupported PDFs/images remain metadata-only. No extraction request leaves the device. Underlying SQLite rollback was tested locally with temporary synthetic data. No production service, credentials or hosted database has been created. Cloudflare Access is a preview access boundary and is not authorization for the eventual financial API.

## V0.2.4 document handling

PDF.js and its same-origin worker run with bounded synthetic inputs, no rendering of PDFs, no dynamic-code eval path, and no optional network resource packs. The screenshot workflow uses a local CLI and a structured observation tied to the image hash. The observation has no posting path. The static ZIP is allowlisted and contains built assets and synthetic samples. Real document ingestion still requires formal storage, authentication and separate security acceptance.

## Round 5 security boundary

| Control | Evidence |
| --- | --- |
| Edge Access on existing production | Anonymous root redirected to login. Deployment and policy unchanged. |
| Access-signed private API | Isolated RSA test rejected absent, expired, future-issued, forged, wrong audience and issuer, and other subjects. Actual Cloudflare audience and iPhone flow remain a staging gate. |
| Mutation, request and cache policy | Exact origin, intent header, revision/idempotency checks, scoped D1 limits, bounded bodies, safe errors, CSP, immutable file lookup, private no-store and no private service worker. Tested local Workerd and private browser path. |
| Storage | D1 platform encryption protects storage at rest in hosting; the D1 ledger remains decrypted to authorized service processes. AES-GCM additionally protects original R2 documents and portable archives. Distinct keyrings, ciphertext integrity and independent restore were tested. |
| Exposures still to verify | Deployed origin variants, alternate Cloudflare bindings and live JWT rotation, Safari installed app logout and cache cleanup from older versions, encrypted test restore under production limits and automated backup retention. |

Financial attachment bytes are MIME/signature checked, size bounded and served as downloads. Extraction runs client-side in the existing bounded same-origin PDF worker. Screenshots can be recorded via existing structured observation imports; automatic in-app OCR and Tiger/Moomoo real statement acceptance remain pending. The route publishes no financial records to shared caches. Redaction of real PDF metadata and known personal identifiers needs a separate real-data acceptance design. Choose purposeful account identifiers before any migration and review all source export/download paths on the device. See [backup](BACKUP_RECOVERY_SPEC.md) and [deployment](RELEASE_SPEC.md).

## Round 6

V2 shares the same server-side Access verification, isolation and no-store policy, and applies mode/revision checks in the write transaction. Restore quarantine denies reads and ordinary writes until the authenticated final seal. Archive and market keys use distinct keyrings. Market consent uses only pinned provider origins, a one-use PKCE state and an exactly verified `quote:read` grant. The market-generation fence stops an in-flight exchange from reversing a disconnect. The Worker does not issue account, fund or order calls.

PDF text extraction disables worker network prefetch, image decoding, font activation and executable evaluation. File size, pages, extracted item count, total text size and wall-clock time remain bounded. The V2 build has no file import surface. The V1 synthetic importer remains the test holder. Existing original-file encryption and upload bounds remain a compatibility path. No institutional validation on real statements was performed. [Isolation and iPhone acceptance](docs/ROUND6-STAGING.md)

## Round 7 evidence and financial statement safety

The same owner and origin checks apply to V2 evidence, migration, reports and original downloads. Files are bounded, hashed and encrypted in private R2. Direct originals download as attachment with no-store and nosniff. A file uploaded during an unsuccessful journal mutation can leave an unreachable object. Only a guarded D1 index makes a file available. A restore exposes no files or ledger rows until the authenticated seal and referenced events validate.

PDF text extraction runs in the browser with local, bounded parsing. The Worker validates the extracted representation and origin hash, and requires the owner to confirm the batch. The raw PDF and its representation are retained distinctly. The server derives CSV and structured JSON fields from bytes. Contradictory balances and materially inconsistent overlapping source rows stay unresolved. Cloudflare Access, encryption and billing limits remain subject to agreed remote and device validation. [Isolation](docs/ROUND7-STAGING.md)
