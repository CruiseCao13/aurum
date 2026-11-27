# Backups and recovery

The encrypted `.ae1` format wraps a portable UTF-8 JSON v1 manifest in AES-256-GCM. It includes the archive creation UTC instant, original ledger revision, SHA-256 of the serialized state, the complete validated snapshot and all registered originals with MIME, size, timestamp and SHA-256. Derived balances and reconciliation state can be recomputed from it. The extraction utility verifies the authenticated payload and every file before it creates a private output directory. A `VERIFIED` marker denotes completed extraction.

File keys and backup keys are independent keyrings, held as Worker secrets. Each object is sealed with a random 96-bit nonce and an authenticated purpose, key ID and object ID. Original storage is private, addressed by SHA-256, and downloads verify integrity again. A keyring may contain old and new keys. Select a new active ID to encrypt new objects and keep old IDs readable until old data has been migrated or expired. To rewrite all current originals under a new key, restore a complete archive into new isolated storage configured with the new file key, compare the records, and coordinate a separately approved switch. Keep independent copies of historical backup keys as long as their archives remain in use. No key or recovery material should travel with its archive.

D1 exports a consistent state and indexed object-list read. R2 objects are immutable, and upload verifies then indexes an object. An interrupted write can leave an unindexed object, which the API cannot read. A retry with the same content can attach it. D1 and R2 have no cross-service transaction. Failed restores may leave invisible objects in the empty target bucket, and retention or cleanup must avoid deleting objects referenced by an indexed archive. Indexing evidence and saving originals are separate steps. A preview saved before an original upload failure does not imply the original was archived. CSV and JSON keep their structured records. PDF, PNG and JPEG originals have a 256 KiB object cap. The complete in-memory archive limit is 8 MiB plaintext and 12 MiB encrypted payload. Large files and large archives require a chunked or streaming release.

## Local and independent restore

- Restore a portable file into a newly migrated empty workspace through Settings or API. Keep the existing workspace intact until verification. File names, report references, confirmation history, balances and original files round-trip in the Workerd integration test. Original plaintext never needs to be uploaded to another AI or parsing service.
- For Cloudflare-independent extraction, install the pinned repo dependencies and run `node --experimental-transform-types scripts/recover-archive.ts /private/archive.ae1 /private/keyring.json /private/new-output` on a trusted host. Use mode 0600 for the keyring JSON (`{"backup-key-id":"BASE64_32_BYTE_KEY"}`) and a new local directory on encrypted storage. The output contains `manifest.json`, `ledger.json` and content-addressed originals. The marker confirms extraction. Import into a fresh relational system remains an explicit migration. Do not publish the plaintext output or store it in the repo. A lost key renders its encrypted archives unrecoverable.
- For an approved remote installation, schedule an encrypted daily copy via an explicit Cron Trigger and `SCHEDULED_BACKUPS=enabled`. The implementation writes at most one immutable object per UTC date. Start with 14 daily copies plus a manually downloaded monthly independent archive retained according to recovery needs. Configure retention only on `backups/` after calculating usage and obtaining authorization. The cron and retention are disabled in the committed example. Treat D1 Time Travel and restricted SQL export as supplemental operational tools. SQL alone misses file bytes. An automatic backup on the hosted service and the retention lifecycle still require a remote recovery drill.

Roll back application releases with a compatible API and database schema. Restore data into isolated storage first if corruption requires it. A rollback must never overwrite or delete confirmed newer records.

## Round 6 segmented ledger archive

V2 checkpoints immutable events at a monotonically increasing sequence and authenticates the chart in part 0. Chart and ledger data are sealed in 128-record AES-256-GCM segments with archive ID plus part number in associated data. Each part records the previous ciphertext SHA-256. The final authenticated seal confirms the sequence and complete part count. Generation advances one part at a time and can be resumed. The daily cron uses private R2 objects and an ETag-guarded cursor. Incomplete daily archives remain visibly incomplete and can be resumed by ID. Retention must affect only verified generations according to an approved lifecycle policy.

In an empty destination, the header starts quarantine and the repository commits each verified part atomically. Restored rows are invisible to financial API reads until the last seal. Authentication failure, wrong order or wrong key leaves that part uncommitted. An exact previously accepted part can be replayed. Preserve prior key versions across rotation. A fully restored target can use independent D1/R2; Cloudflare-independent operations can also save the parts as `<root>/<archive-id>/<part>.ae1` and run:

```sh
node scripts/restore-segments.ts /private/archives ARCHIVE_ID /private/backup-keys.json /private/new-ledger.sqlite
```

Keep keyring permissions at 0600 and target files on encrypted storage. The tool writes a new local SQLite file. Only its verified completion output marks usable restoration. The archive format covers the V2 journal and chart, which reconstruct summaries. V1 originals, document manifests and review decisions remain in the separate V1 archive. Accounts, statements and preferences introduced later will need versioned archive coverage before cutover. Market credentials are intentionally out of financial archives. See [staging verification](docs/ROUND6-STAGING.md).

## Round 7 evidence envelope

The original segmented format also supports optional evidence, legacy snapshot metadata and an original-file manifest. Each original occupies its own authenticated encrypted segment. The final seal verifies the complete chain and all referenced journal events. A restore remains unreadable during quarantine and verifies original hashes. The independent SQLite restore command creates an adjacent restricted `<output>.originals` directory when the archive contains originals. V1 source data is recoverable through the original sealed format as well as explicit migration to V2. Retain both backup key generations across rotation. [Approval and restore drill](docs/ROUND7-STAGING.md)

## V0.6-alpha.1 长期策略

定时分段备份在新日期开始时比较当前账本修订与前一完成版本，确认对应归档的末段存在后复用同一修订的归档。手动完整导出仍会生成新快照。带写入的账本继续生成完整、认证加密且具有链式校验的分段格式。修订戳为可选字段，旧归档继续可恢复；独立 SQLite 恢复应用 0005 报表投影。独立恢复时仍逐段验证全部密文和哈希。

增量方案应引用已认证完整基准的 ID、末段哈希和账本序列，再按最近提交的事件、修订后的证据元数据和新增原件形成有序归档。恢复先加载基准，依序验证并应用增量，链条缺段、篡改、重复或缺旧密钥时停止；保留周期应按依赖链删除。建议先验证每周完整与按日变更量的双层保留策略，确认保留周期、可用容量和实际预算后再开启。增量链本轮仅评估，备份生成与恢复仍使用完整归档。

## V0.7-alpha.1 手机导出

私有工作区设置页可以下载含 `<归档ID>/<序号>.ae1` 的 ZIP，文件均为已有认证密文，ZIP 不再次压缩或读取浏览器中的解密密钥。前端持有当前归档 ID 和已下载的分段，网络中断可以原样再试，离开设置后会清除内存中的状态。受手机资源控制，打包上限是 64 MiB；需要更大导出时使用独立分段下载流程。当前每个分段最多 8 MiB，因原件与外层加密两次编码，`4 MiB` 原件在该边界内。本轮用浏览器下载的 ZIP 解压并交给独立 SQLite 工具实际恢复。合成恢复与真实设备验收分开。

归档仍兼容旧的 `aurum-segmented-1` 格式。超过旧凭证元数据阈值时，数据库储存带前缀的 gzip 文本，旧明文 JSON 可继续读取。旧二进制不能读取新增压缩值，软件回退必须选支持该格式的版本。日常增量链尚未启用。

## V0.8 长期使用

API 层支持隔离验证、历史恢复、重复重置和自动安全备份。数据库修订号在重置和覆盖时仍递增。安全备份必须完整、对应当前修订。覆盖前核对目标 ZIP 与预览摘要，确认后在同一 D1 事务中替换账本并重算投影。每次操作有独立审计收据。自动和手动归档不属于账本替换范围。超过原子覆盖上限的备份使用独立分段恢复。 [iPhone 流程](docs/STAGING-REAL-DATA-READINESS.md)

选择 ZIP 后，客户端自动调用隔离验证接口并显示时间和计数。所有者确认风险后，客户端续接安全备份，提交绑定当前修订及目标文件的确认令牌。恢复成功后核验账户、事件数量、余额、当月汇总及凭证索引。重置成功后自动核对初始账本、趋势及财报。核验响应失败时，界面区分已提交的数据变更和未完成的核验。
