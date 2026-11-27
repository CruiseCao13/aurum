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
