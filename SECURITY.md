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

## V0.7-alpha.1 隔离审查

| 边界 | 已实现和本地验证 | 远端或后续验收 |
| --- | --- | --- |
| 所有者身份 / 入口 | 规范 origin 校验；应用壳、静态资源、凭证、财报、备份均经过 RS256、issuer、audience、subject 和有效期校验。合成身份验证拒绝欠缺/错误的令牌以及不同 origin。 | 实际 Access 登录、非所有者拒绝、备用入口、登出及 PWA。 |
| 请求与 D1 | 写入使用同源 Origin、自定义意图、修订条件及大多数财务操作的幂等键；数据查询使用固定 SQL 和参数。并发及重放不会重复入账；失败的迁移回滚。 | 真实 Workers Free CPU、D1 和 R2 指标；访问策略和 Token 最小权限。 |
| 上载与图片 | 加密前验证上限、内容类型提示、签名、哈希及结构。原件下载为附件及不可共享缓存。PDF 只抽取文本，禁 eval、Wasm、字体和网络特殊加载，最多 24 页，逐块限制文本。 | PDF 结构和文字仍在设备侧解析，服务端核对文件哈希及入账约束；须用批准的真实样本独立核对。图像只作为附件，原生 OCR 未启用。 |
| 密文及缓存 | 文件和备份各用独立 AES-GCM 密钥环，按 ID 绑定密文。静态私有资源和所有数据响应禁缓存。手机 ZIP 内只有密文段；挂载内存中的 ZIP 链接卸载会释放。 | 所有者保管、轮换与恢复；ZIP 在真实设备上的「文件」流程。 |
| 行情 | 既有 OAuth 按实际范围限定，仅开行情读取能力。没有交易或资金操作。 | 地区、费用、实际授权和账户读取验证。 |

密钥与完整原件不写日志、不纳入 UI 错误报告。V0.7 的较大元数据以带上限的 gzip 格式保存，解包限制输出。耗用偏大的文件和档案不能由本地测量推断免费计划可运行。本轮增量备份链维持关闭。

## V0.8 staging 测试账本清空

试恢复上传的是用户从「文件」选中的加密 ZIP，使用备份密钥解密并重建独立临时账本。校验分段身份、链序、凭证引用、原件哈希和复式平衡。确认仅在验证通过、当前归档头匹配、修订号一致且还没有清空收据时开放。证明与清空许可使用不同的认证加密用途。现有 Access、所有者校验和同源保护贯穿每一步。

一次性清空仅在固定 staging origin 可用。数据库在单一事务中记录许可、删除当前关联数据、清空投影并增加修订号。普通事件与科目的删除触发器在其余时间保持保护。保留 R2 加密对象和归档。空账本验证通过同一查询层核对当前账户、活动、凭证、走势和财报。详见 [iPhone 操作](docs/STAGING-REAL-DATA-READINESS.md)。
