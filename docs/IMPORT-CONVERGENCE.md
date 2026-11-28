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

## 已复现的问题

| 复现条件 | 根因 | 修复及回归 |
| --- | --- | --- |
| 选择无法识别的 CSV 或 PDF | 读取的文档都会进入同一成功提示 | 分开显示读取、解析、待映射、仅留档及分录写入。离线浏览器可按原件映射字段。 |
| PDF 的一笔运行余额偏差一分，或新旧账本期初矛盾 | 旧确认只过滤不平流水，仍然改变批次状态 | 后端拒绝提交，原件及待复核状态保留。直接 API 与受保护 Worker 回归覆盖。 |
| 已识别银行表格采用备用标题 | 固定标题错误挡住几何解析 | 纳入 #13 的回退。可预览差额，正式确认仍由账本核查。 |
| 下载核验报告 | 导出沿用本机比较对象，内含原文件名和金额 | 单独构建脱敏报告。只保留结构坐标、格式、错误位置和结果，浏览器断言敏感字段缺失。 |
| 同一笔原件参考编号来自改列后重导出的文件 | 仅按文件校验无法涵盖跨导出的重复 | 复用按账户及参考号和流水事实比较；相同事实补关联，冲突或无法确认的合并保持待核对。 |
| 账单流水与以前手工录入的同日同额交易重叠 | 余额严格核查阻止批次确认，旧的关联入口仅查询已确认批次 | 待确认区允许选择已有交易。选择、原件逐笔凭证关联及整期验证通过同一账本提交。将同一笔误选为独立交易时，所有分录都保持原状。 |

## 本机验收路径

从 [staging 本机入口](https://aurum-staging.cruisecao33.workers.dev/?ledger=local#capture) 进入 Safari 账本，选择「在此设备核验银行 PDF」。可填写从原件抄录的笔数和期末余额进行比对。需要排查时只下载脱敏 JSON，原件和完整核验数据保留在设备。选中原件后可进入正常导入预览。余额级、合计与笔数级、格式级分别展示。未识别的证券文件可以手工映射现金流水，成交、证券结算和持仓仍需要相应版式解析器。全部版式兼容性最终以所有者真实文件和 iPhone Safari 核验为准。
