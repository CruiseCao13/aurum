# Aurum — Product Requirements
Version 0.1 | 2026-11-27 | Private, single-user application

## Purpose
A beautiful, practical, secure personal wealth management app that makes financial position and long-term progress immediately understandable. Reduce manual entry and duplicate work. Encourage disciplined saving and long-term accumulation, not compulsive checking or trading. The owner supplies business requirements and feedback; AI handles engineering.

## Product priorities
Usability and financial correctness first; visual excellence is a mandatory acceptance criterion, as are security and recoverability. Keep the interface calm and sparse. No feature exists solely to demonstrate technology.

## Platforms and navigation
Start with a responsive, installable PWA for iPhone and desktop; evaluate native Apple clients only if the web experience demonstrably falls short. Five top-level destinations: Overview, Assets, Capture, Markets, Settings. Private login precedes real data access. Desktop navigation may adapt without changing the conceptual hierarchy.

- Overview: net worth in selected base currency, change over selected period, one primary interactive trend chart, key asset categories and concise monthly financial performance. Default to long-term perspective; clearly distinguish contributions from market returns. Details on demand.
- Assets: bank accounts (two initially, details supplied later), cash, investments, receivables and liabilities; account balances, historical snapshots, transactions, income and expenses; create/read/update/delete, filters, search and correction history. Receivables are not available cash. Support partial repayments and due dates. Income includes salary, overtime, allowances and bonuses. Expense categories and account types configurable. No assumptions about actual balances or bank names.
- Capture: one entry point for quick manual entry, bulk balance updates, CSV/XLSX/PDF statements and images/screenshots (bank, payslip and broker); structured parsing first, optional AI recognition for unstructured documents. Preview/edit/confirm, duplicate detection, source provenance, reconciliation, undo or correction. Never silently post uncertain data. No AI cost for ordinary deterministic entry.
- Markets: combined Moomoo and Tiger positions, account equity/cash and market changes; official read-only broker APIs where supported, quotes, FX, watchlist, last update and stale/delayed indicators. Do not implement trading, order management or withdrawals. Verify Singapore account eligibility, least-privilege access, data licensing, connectivity and fees before production integration. If read-only authorization cannot be enforced, require a safer alternative (manual import, etc.). Disconnected sources retain last known values with timestamps; never imply bank balances are live.
- Settings: system/light/dark/Aurum gold appearance, system/Chinese/English language, user-selectable SGD/USD/CNY base currency (extensible), balance privacy, account connections, sync preferences, security/session controls, backup and data export, simple feedback and app version.

## Financial model
One authoritative ledger/account model; reuse proven bookkeeping logic where appropriate. Store original currency, exact decimal amounts, source timestamps, FX rates and valuation provenance; base currency changes presentation, never original records. Distinguish balances/snapshots from transactions; avoid double counting broker equity and its component holdings, transfers, deposits and withdrawals. Handle fees, dividends, realized/unrealized P&L, liabilities and missing FX. Explain net worth changes and savings without confusing cash flow with investment gains. Historical valuation policy and performance formulas must be documented and tested. Use timezone-aware dates (default Asia/Singapore, user configurable where needed). Never fabricate missing prices.

## Security and portability
Single private user; disable public signup. Mature authentication, strong password handling, MFA/passkey where supported; HTTPS, server-side authorization on every data access, least privilege, private storage and database, server-only credentials. No real financial data or secrets in GitHub, development, tests, logs or public previews. Encrypt backups, verify restore, support complete portable export (structured data plus relevant attachments and schema version). Soft deletion or auditable correction, migration safety, session revocation. AI recognition is opt-in and sends minimum necessary content; review provider retention/privacy before enabling. Protect against malicious documents and untrusted model output.

## Explicit exclusions
No embedded AI financial analyst or investment recommendations; use ChatGPT externally if desired. No PDF report generator, separate database admin dashboard, automated trading, multi-agent autonomous development platform, public/multi-tenant product, or unnecessary dashboards. Retain data export for portability, not report production. Simple feedback is sufficient; automatic code repair/release is optional later.

## Milestones
0.0: compare Sure, Ghostfolio, Actual Budget, Securo and suitable libraries; inspect source, licenses, data models and tests, run a small feasibility spike; decide whether to extend one base or reuse modules/libraries. Do not combine full stacks blindly.
0.1: polished running prototype with mock data, all six screens including login, functional navigation, chart drill-down, basic CRUD, capture preview, persisted preferences and accurate currency switching using labeled fixture rates. Validate iPhone and desktop layout. Mock authentication/data explicitly labeled, no real credentials.
0.2: reliable financial core, secure authentication/storage, import/reconciliation, backup/restore and integration tests.
0.3: authorized broker/FX/market connectors and optional intelligent import, with clear fallback behavior.
1.0: private deployed PWA, cross-device sync, security and recovery tested, visual/user acceptance. Refine feedback-driven updates without overengineering.

## Acceptance
Home answers: how much do I have, what changed, where is it? No clutter or clipped labels. Essential actions easy to find and quick to complete. All settings actually work, including locale and theme. Manual entry target ~10 seconds for common cases; typical actions within three taps where practical. Accurate ledger, transfers, FX and snapshot calculations verified against fixtures. No unauthorized data access, duplicated imports or silent data loss. Restore drill succeeds before real data. Browser, mobile, accessibility, performance and failure-path evidence required. Real iPhone testing by owner remains necessary for final approval.

## Budget
Maximum additional development AI/token spend US$500, not a target or authorization to spend it. Use included subscription capacity first; no paid service, API key, domain, hosting or extra usage without owner approval. Track spend separately for development and operation. Prefer bounded tasks. First milestone no incremental paid spend. Production service/data costs separately approved.

## V0.1.1 / V0.2 priorities

Aurum serves one private user accumulating wealth over time. Product acceptance starts with an interactive owner-only HTTPS preview that opens in iPhone Safari and installs as a standalone PWA. Keep all preview data synthetic. The owner verifies install and daily workflows before production release.

Replace the diamond with an original coin or monogram. Present Meridian, Hallmark and Bearing in app context before fixing the identity. Light uses white and neutral gray. Dark and Aurum use neutral graphite. Keep metallic gold an accent and reserve material effects for the icon.

Overview prioritizes net worth, asset/liability totals, available cash and a single long-term chart. Separate cash savings, sample market movement and transfers. Assets prioritizes categories, original currency, balance updates and dated history. Capture prioritizes common income/expense, transfers, loans and repayment, then predictable import with explicit review. Market fixtures label costs, unrealized gains, index moves and stale status. Settings groups preferences, connections, backup, restore, feedback and version.

V0.2 can ship in independent slices. Alpha.1 implements local synthetic ledger improvements, bounded CSV review and schema-checked restoration. Real authentication, private database, reliable wider import, encrypted backup and operational deployment remain separate milestones with independent tests and review.

## Round 3 product direction

Evidence first, ledger first, automation first, exceptions only, and selection over input. The default workflow is upload, process, review the exceptions and confirm, then inspect reconciled results. Round 3 keeps the same brand and navigation. The ledger distinguishes beneficial ownership from registration, captures dates and original currencies, and preserves correction and evidence ancestry. The default automation level is Level 1. No new access to real records, institution accounts or paid services is authorized.

## Round 4 product scope

Support deterministic, supported-layout text PDF extraction and local screenshot observations in V0.2.4. Treat unknown bank layouts and contradictory statements as exceptions. Verify first-period anchors and maintain Level 1 confirmations. The distributable is a static preview restricted to synthetic data pending storage, identity and security acceptance.

## V0.3-alpha.1 private baseline

Preserve the approved brand, themes, navigation and evidence workflow. The separate online private build starts empty, reads the authenticated server ledger and shows pending entries until D1 commits. Private totals use confirmed balances and never borrow demo FX, market holdings or trend points. For real financial files, hosted authentication, private document storage, backups and restore drills must pass before validation. See [database](DATABASE_SPEC.md), [release](RELEASE_SPEC.md) and [verification](docs/ROUND5-VERIFICATION.md).

## V0.4-alpha.1 scale acceptance

The V2 staging workstream begins with bounded appends, indexed activity, exact balances and monthly totals, statement reconciliation and an encrypted portable restore. Ordinary income, expense, transfer and reversal stay responsive without replaying the ledger. Keep the V1 review and import workstream independently available while planning complete migration. Live access, capacity, brokerage rights and real-document acceptance require separately approved tests. [Round 6 staging](docs/ROUND6-STAGING.md)

## V0.5-alpha.1 integration

Use the incremental journal for new entries, evidence-derived postings, migrated V1 history and reports in the private build. Statements remain in review until confirmed, and uncertain transactions keep visible exceptions. Attach the original and its source reference without mutating historical entries to fit a later file. Retain an isolated migration and encrypted restore path. Expose native-currency reports and a printable PDF view with evidence limitations. Live bank formats, brokerage account access and the production cutover need separate approval and validation. [Round 7 staging](docs/ROUND7-STAGING.md)

## V0.6-alpha.1 上线与数据准备

以 Tiger 为首要证券数据来源，以 Moomoo 为辅助。先验证可定位的原始结单与明确的分类，只有经证据完整验证的成本和估值才进入分析。比较财报保留原币，跨币种净额需要同一估值时点的有效历史汇率。隔离部署准备与正式发布分别验收。真实资料导入以 Access、加密原件及独立恢复全部通过为前提。

## V0.7-alpha.1

隔离发布使用独立分支。所有者可用 iPhone 完成授权后的合成验收、凭证确认、原币历史展示及加密 ZIP 保存。金融数据接入依赖真实授权、安全验收、真实结单兼容及独立恢复。不同币种需要同一时点的可信估值才能汇总。

## V0.8 长期操作

备份与恢复覆盖应用长期生命周期。备份可随时创建、验证、存档和恢复。整本账本操作以保护性备份、隔离预览、身份会话校验和明确确认作为前置条件。单条交易与凭证的撤回保留不可变财务审计；账户删除保护余额、引用及历史统计。实时或延迟行情只来自有授权的提供商，并与账本入账分离。
