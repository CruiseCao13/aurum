# 导入收敛审计与验收

## 只读审计 · 基线 96b911d

| 事实 | 证据 | 仍待查明 |
| --- | --- | --- |
| staging 使用独立 Worker、D1 和 R2，构建成功的快照为 `9e7d08a`，树对应 `96b911d` | [快照](https://github.com/CruiseCao13/aurum/commit/9e7d08a) · [Workers Builds](https://github.com/CruiseCao13/aurum/runs/140794655120) · [目标锁定](../scripts/staging-deploy.mjs) | 所有者文件命中哪个解析路径 |
| #11 仍为草稿且可合并。#12 基于旧的分支状态且冲突，#13 可合并 | [#11](https://github.com/CruiseCao13/aurum/pull/11) · [#12](https://github.com/CruiseCao13/aurum/pull/12) · [#13](https://github.com/CruiseCao13/aurum/pull/13) | 三个 PR 均未提供所有者文件的真实验收 |
| PDF.js 与同源 OCR 在浏览器提取；Worker 认证、保存 R2 原件和 D1 分录；本机模式共用同一账本路由并加密存入 IndexedDB | [提取](../src/finance/documents/index.ts) · [路由](../src/server/ledger-api.ts) · [本机存储](../src/local/vault.ts) | 真实版式及 iPhone 内存上限 |
| 文件读取、解析成功和账本入账在界面混用 | [确认流程](../src/UnifiedImportPanel.tsx) 将非 unsupported 文档计为已确认，[账本确认](../src/finance/reconciliation.ts) 即使没有分录也会改变批次状态 | 旧批次须从事件和凭证关联重新解释 |
| 不平账单被逐笔过滤，普通确认仍能把批次改成 confirmed；诊断下载含文件名与具体差额 | [筛选和确认](../src/finance/reconciliation.ts) · [下载](../src/BankPdfCheck.tsx) | 无法据此推定所有者失败的版式或原因 |
| 旧 DBS/POSB 解析器缺少固定标题会中断候选链 | [#13 的针对性回归](https://github.com/CruiseCao13/aurum/pull/13) · [原分发器](../src/finance/documents/index.ts) | 可证明控制流缺陷，适用范围须经公开或本机样本校验 |

## 技术决定 · 实施前

- 保留 PDF.js（Apache-2.0）获取文本与坐标。无文本层使用同源 Tesseract.js/Tesseract（Apache-2.0），只展示识别证据，低置信度进入人工映射。现有日期、精确金额、凭证定位、去重和复式账本继续复用。限制固定标题阻断的分发器，保留不平或歧义结果供复核。
- pdfplumber、pdfminer.six、Camelot 和 Tabula Java 为 MIT。它们适合离线对照或表格识别，运行时需 Python 或 JVM。OCRmyPDF 为 MPL-2.0，依赖本机 OCR/PDF 工具链。iPhone 方案不部署这些服务。
- ofxparse（MIT）适合未来结构化 OFX 输入。Actual Budget（MIT）继续作为交易去重参考。Beangulp（GPL-2.0）及 Firefly III Data Importer（AGPL-3.0）的规则只用于评估，未复制依赖或代码。
- Workers Free 官方每 HTTP 请求 CPU 10 ms，内存 128 MB。解析、OCR 与脱敏留在 Safari；受保护的 Worker 传输静态资源。真实原件和账本使用站点的本机模式。[Workers 限制](https://developers.cloudflare.com/workers/platform/limits/) · [PDF.js](https://github.com/mozilla/pdf.js) · [Tesseract](https://github.com/tesseract-ocr/tesseract)

## 样本边界

沿用仓库记录的 POSB 和 DBS 官方公开样张，以及 NEA 公开的 OCBC 样张。OCBC 样张仅有扫描版式，缺少可逐笔标注的交易。尚未取得完整公开 OCBC、SMRT、Tiger、Moomoo 原件及独立标注；合成案例用于回归和边界。[样本链接和标注](BANK-PDF-VALIDATION.md)
