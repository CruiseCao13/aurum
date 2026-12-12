# Aurum roadmap

Current focus — [monthly private workflow and acceptance](docs/MONTHLY-WORKFLOW.md). The isolated suite covers mixed file batches, protected PDFs, original recovery and a second browser profile. Remaining acceptance requires the owner's Access session, actual source layouts and Safari on an iPhone. The table below records earlier milestones.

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

## V0.6-alpha.1 上线验收顺序

1. 审查 PR 并由所有者批准隔离部署。用合成数据验证真实 Access 身份、权限及远程额度。
2. 经批准配置独立文件和备份密钥并演练恢复。确认原件保护后，使用经批准的 Tiger 新加坡原始版式做有限兼容性验收，再验证 Moomoo、银行和工资单。
3. 上线前优先补齐凭证按文档分表、旧事件投影回填、长期准确性验收和证券分录入账。大型旧账本、费用、市场授权按隔离测量决定。
4. 日常变更备份的发布依赖完整/增量链的独立恢复测试。正式数据接入按验收问题修复。

操作见 [手机端隔离测试步骤](docs/ROUND8-STAGING.md)。

## V0.7-alpha.1 验收门槛

使用 [iPhone 部署步骤](docs/ROUND9-STAGING.md) 完成受控部署，再用合成资料验证 Access、D1、R2、Free 限额与真机体验。对真实 Tiger 版式的核查应在隔离环境通过后开始，逐个验证有凭证的财务缺口。独立恢复需使用保留的密钥及可复验原件。对超出元数据或备份上限的真实规模，优先按证据优化存储。

## PDF 录入验收

[本机验证记录](docs/PDF-AUTOFILL.md)覆盖银行与工资单同批核对、券商现金、重复导入及加密恢复。下一步在真机 Safari 核对文件选择、解锁、离线重启和恢复，再按经许可的各机构版式分别记录可核对的笔数、余额和异常。保留手工映射及原件待核对路径。
