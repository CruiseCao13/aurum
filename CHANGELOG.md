# Changelog

## 2026-12-21 · 账本核对、银行导出与本机 iOS 工程

- 统一月度收支分类和期间报表口径，区分转账在途资金、投资现金流与买卖盈亏。核对换汇两端金额，缺少当日汇率或存在待核对余额时提示净值不完整。
- 阻止通过普通交易更正或底层冲销命令绕过已有凭证关联。每月储蓄目标按生效月和币种保存，并随账本备份和恢复。
- 支持部分 UOB 存款表格及含逐笔余额的 CSV。修正 DBS / POSB 导出把转账说明当作收款方的问题。支付宝和微信支付人民币钱包 CSV 将银行卡代扣及不确定记录留待核对。
- 增加使用现有加密本机账本的 Capacitor 工程和截图选择入口。签名、系统认证、文件分享及真机验收仍需在 Apple 设备上完成。测试数据全部虚构。

## 2026-12-21 · 入账后的余额走势

- 总览可切换净资产和单个账户的原币余额。净资产资料不足时优先展示可用账户。历史账单按末次余额日期选择时间范围。
- 支持查看首日多笔入账的变化。单点显示原因，缺失账期断开曲线，最新账期后的入账日提示尚未对账。隐藏金额时同步隐藏图表。

## 2026-12-12 · 多份账单集中核对

- 跨文件统计同一商户的笔数和金额，支持查找、筛选、查看原始流水、改选类别和撤销未提交的修改。保留 NETS QR 脱敏编号后的完整商户名。
- 已选账户的转账可在导入前核对。导入后单独展示存在多组匹配的候选，确认后重新计算可配对流水。异常列表支持按类型筛选和搜索。

## 2026-12-12 · 跨期核对与消费分类

- 支持在录入前核对 POSB 上期末交易和 OCBC 存款明细。按页定位日期问题、保留部分预览及完整脱敏版式。
- 标记缺失及重叠账期。按账户复用消费分类，核对续行中的转账引用。保留既有 D1、R2、备份与回滚流程。

## 2026-12-12 · POSB 银行月结单

- 「录入」支持 POSB Payroll Account 的文本月结单，可直接重读先前仅保存原件的 PDF。按实际列位置区分收支，核对跨页余额及银行汇总。
- 区分同日同额的不同卡消费。重复选择相同账单，或重新下载后整份明细完全匹配时，避免重复入账。见 [iPhone 重试步骤](docs/MONTHLY-WORKFLOW.md)。

## 2026-12-12 · 私人测试版月度导入

- DBS、POSB、OCBC 银行交易 CSV 支持原始列结构和服务端复核。文件可以分批确认，缺失币种或余额时保留核对提示。
- 银行与券商入出金按证据关联。复用已确认的账户与商户规则，券商预览列出成交和持仓。
- 个人财报按到账日期汇总已匹配的工资单，可查看工作月份、加班、津贴、奖金与扣款。
- 返回前台后刷新云端总览或资产。测试站发布只读核对 D1 版本。见 [验收说明](docs/MONTHLY-WORKFLOW.md)。

## 未发布 · PDF 录入

- 可在本机解锁 PDF，核对收支和期初期末余额，选择同一账户的多期账单后一次确认。首期余额需单独勾选。
- 增加银行单列金额和券商借贷分列识别。支持带工作月份的 SMRT 工资明细，关联银行工资并避免重复记收入。
- [复核步骤、合成样本和未验证范围](docs/PDF-AUTOFILL.md)

## V0.8 alpha.1 长期数据管理与只读行情

- 备份历史、后台自动备份设置、独立试恢复、原子覆盖和重复重置进入统一设置流程。
- 增加手动交易纠正及删除、账单撤回和零余额账户删除，并保留财务审计。
- 市场页使用授权来源刷新行情。新增 Tiger 的 OAuth2 只读报价与 Moomoo 的独立只读资金和持仓快照。

## V0.8 alpha.1 正式使用准备

- 增加 iPhone 加密 ZIP 独立试恢复、staging 一次性二次确认清空及清空后状态核验。
- 明确净资产变动起算日，并增加按原币显示的图表纵轴。账单行采用本地化日期和对齐金额。
- 发布门槛增加损坏备份、清空取消与事务回滚、空账本和独立恢复的端到端回归。

## V0.8 alpha.1 staging 验收修复

- 录入页使用可见文件选择器，分阶段提示 PDF 解析、加密存储及确认入账。
- 总览按日重建账面净资产，支持七档时间范围、单点显示及触控和键盘定位。
- 加密存储诊断增加 R2 密文回读验证。staging 自动部署前验证真实浏览器文件选择和本地 Workerd 全流程。

## 0.1.1- Rebuilt the wordmark and imagery with three original brand candidates and provisional Meridian PWA icon.
- Redesigned neutral themes, Overview, grouped Assets, quick Capture, Markets and Settings. Added asset/liability totals, sample cost and unrealized gain, and responsive sheets.
- Preserved a reversible V0.1.1 build between the UI and ledger stages.

## 0.2.0-alpha.1

- Added classified ledger entries, linked lending and investment funding, dated balance updates and reference-based reversal.
- Added saved asset snapshots, bounded deterministic CSV review and validated JSON backup/restore.
- Added regression coverage and documented production authentication, private storage and encrypted backup work.

## 0.1.0

- Implemented a responsive mock login and five navigation destinations.
- Added deterministic valuation, synthetic historical snapshots and broker fixtures.
- Added local account creation, editing, archival, reviewed entry, transfers, partial repayments and undo.
- Added persisted currency, language, appearance and balance privacy, JSON export and offline app shell.
- Added financial calculation, storage and browser regression coverage.

## 0.0

- Reviewed Sure, Ghostfolio, Actual Budget and Securo source, licenses and tests.
- Validated the static React/TypeScript build and Chromium workflow.
- Recorded implementation and reuse choices in [ARCHITECTURE.md](ARCHITECTURE.md).

## Round 3 — 0.2.3-alpha.1

- V0.2.1 added exact, balanced and append-only journal operations, origin uniqueness, legacy migration, and local SQLite transaction verification.
- V0.2.2 added structured evidence, resumable file selection, hash deduplication and separate batch review.
- V0.2.3 alpha.1 added two-sided matching, suspense choices, transparent statement differences, and original document-to-event locations in Capture and Assets.

## V0.2.4

- Extracted supported DBS/POSB, OCBC and SMRT text PDFs with provenance and exact reconciliation.
- Added PDF/CSV/image evidence links, explicit opening anchors and checked historical account balances.
- Expanded transfer matching and added bulk confirmations, deferrals and user-confirmed classification rules.
- Added a checked ZIP export for Cloudflare Workers Static Assets.

## V0.3.0-alpha.1

- Added an isolated private Worker API, Access JWT verification, D1 migrations and atomic/idempotent revision commits. Added private R2 document encryption and independently verifiable portable archives.
- Added an online private UI, empty initial workspace, explicit pending and conflict states, refined type and reusable journal projections, and a waiting update notice for the synthetic PWA.
- Added a dormant quote-only Moomoo adapter validated with synthetic replies and an iOS client roadmap. See [Round 5 verification](docs/ROUND5-VERIFICATION.md) for acceptance boundaries.

## V0.4.0-alpha.1

- Added narrowly scoped financial append, indexed projections, pagination, statement-difference reconciliation and an opt-in private browser build.
- Added segmented encrypted V2 archives, independent SQLite restore and bounded daily backup execution.
- Added optional Moomoo quote-only consent and an encrypted token store. Live verification remains pending. Hardened existing synthetic PDF text extraction.
- Added isolated Cloudflare steps and SwiftUI/Android storage and API boundaries.

## V0.5.0-alpha.1

- Unified private posting and evidence on the incremental journal for fresh or explicitly migrated V2 workspaces.
- Added authenticated files, timestamp-preserving imports, precise statement reconciliation, transaction filters and private reports.
- Added whole-workspace evidence and original-file restoration to D1/R2 and independent SQLite.
- Kept broker access and real-file acceptance pending separate authorization.

## V0.6-alpha.1

- 将证据匹配上下文限制到相关来源键与关联分录，利用日投影重建月结单余额。导入同一批内的重复原件可跳过。
- 新增 Tiger 和 Moomoo 合成 PDF 结单解析、精确 FIFO 和有证据的期末估值。
- 报表新增日投影、跨月及跨年比较、工资和投资实现收益拆分、原币财富变动与支出分析。
- 准备隔离 staging 自动部署门槛与缺密钥的验证步骤。未变更现有 Cloudflare 资源。
- 定时备份可复用同一修订的已完成加密归档，提供独立 SQLite 恢复演练。

## V0.7-alpha.1

- 锁定隔离 Worker、D1 UUID、R2 及专用 GitHub 分支，加入部署前私人构建校验和本地预检。
- 私有资源一律执行所有者身份及 origin 校验。加强 PDF 有界读取，提升原件至 4 MiB，凭证元数据受限压缩。
- 绑定有明确参考号的跨月退款至原支出，保持未能匹配的交易待审。新增按已记录原币余额计算的首页历史走势。
- 提供手机端可恢复的加密 ZIP 下载和独立恢复核对。保持既有备份格式和旧密文读取。

## V0.8-alpha.1

- 重建私人工作区的总览、资产、录入、市场和设置。恢复小眼睛和交互走势，分开开户、记账及上传流程。
- 增加按机构及分类管理账户、原币期初余额、资料编辑和归档。期初余额记入权益。数据库继续阻止修改账户的财务字段和交易。
- 支持预览并指定银行结单对应账户。原参考号和源账户仍用于去重。保留图片和未识别原件，明确显示解析、存储及网络故障。
- 结合券商结单显示持仓、成本和原币损益。报价权限与账户同步分别标明。
- 在同一 Access 站点提供独立演示、持久偏好、工作区自检及空工作区加密恢复。

### V0.8-alpha.1 staging 交互修复

- 选择 ZIP 自动校验并显示恢复预览。显式确认恢复或重置后自动校验身份、保护当前账本、执行并核验结果。恢复、重置和备份历史分别报告进度和错误。
- 账单确认自动串接加密原件上传及实际入账，随后刷新账本、余额和财报。处理半完成重试与重复原件。
- 工作区状态和已授权券商账户在打开时读取。证券持仓按有效授权行情估算市值。Tiger 增加独立、默认关闭的账户只读适配器。

### V0.8-alpha.1 JSON 数据交换

- 录入页支持 `aurum-exchange-draft-0.1`。合并 POSB、OCBC、SMRT 和 Tiger 的来源，预览账户、余额、流水、匹配和缺口，经确认后原子入账。
- Tiger 的结单现金与证券估值保留原币和日期。授权行情可用于估算导入持仓，结单 NAV 差额及缺失交易历史按实际状态展示。
