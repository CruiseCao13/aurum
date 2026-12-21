# Evidence and import

## 银行导出与同批确认

参见 [月度文件核对](docs/MONTHLY-WORKFLOW.md)。识别 DBS/POSB 的 Reference、Debit Amount、Credit Amount 和三列 Transaction Ref，以及 OCBC 的日期、Description、Withdrawal、Deposit 和可选余额。必须有可辨认的机构与账户头。重复的交易代码不作为去重主键。币种缺失时用指定账本账户补齐。原始 CSV 由服务端再次解析，不能通过客户端修改预览金额入账。没有完整期初与期末的交易明细不证明整期平衡。

已就绪的文件可单独确认。保留未选好账户、冲突或校验失败的草稿。自动关联先查共同交易引用；无此依据时，只在两边互为唯一候选、同币种等额、收款晚于或等于付款且相差不超过三天、个人全额持有且银行描述指向该券商时自动关联。缺少明确收款方的候选留给用户确认。手工确认的分类规则可停用或撤销应用。

## 同批核对

消费按来源机构、原始账户、币种和完整商户名分组。只移除已知卡交易前缀、结尾的国家日期标记和 NETS QR 固定格式的编号占位。保留分店数字，商户名中残留遮挡标记时不创建规则。每笔消费仍是独立流水。汇总以最小货币单位计算，重叠原件的预览不能当作账本合计。改选类别通过每份原件中的首个对应行号提交，服务端在确认时重新检查商户范围。自动建议不创建用户规则。

转账预览只从已选定的个人资产账户与未配对的历史流水取候选。检查币种、反向等额、不同账户、时间窗口和显式引用冲突。普通候选限定转出当天至后三天。多笔关联时不按日期或导入顺序决定归属。每笔转出最多检查 48 个同额候选、展示 12 个，截断时禁止自动选择。全部未配对流水仍保留在手动选择区。确认时按当前修订号复核每一侧是否仍待配对。

## 当期银行账单

- 优先读取有明确起止日的账期。仅有月末截止日的 POSB Payroll 明细，首页开头连续的上期最后一天交易保留在 activity，归账日为当期首日，allocation 标记为 period-start，不填造银行入账时间。只有存在当期流水、全表金额和结转可核对且用户确认后才能暂存为可入账凭证。
- OCBC Wealth Report 的存款明细须同时具备机构、账期、起息日、账户、三列一致的币种、期初、交易、独立合计和期末。利息汇总与平均余额不产生分录。多账户冲突阻止入账。
- 无效日期的部分预览仅在设备内存中使用。修正按页码及页内文字行应用，整表重新解析，保留 dateFix 字段和原件。诊断文件按 PDF 提取上限记录所有行的坐标、类型和安全错误码，排除原值及私人预览。
- 已确认的消费分类可按原始账户指纹、机构、币种与商户复用。未匹配转账继续待核对。详见 [iPhone 操作](docs/MONTHLY-WORKFLOW.md)。

## 私人账本的 PDF 录入

POSB Payroll Account 月结单使用 PDF.js 在设备上读取文本坐标。只有产品名、账户和完整的 `DATE / DETAILS OF TRANSACTIONS / WITHDRAWAL($) / DEPOSIT($) / BALANCE($)` 表头均符合且币种无冲突时，才将仅标有 `$` 的金额列按 SGD 处理。单独的 `As at` 必须指向唯一的月末日期。按列区分借贷，合并续行描述，逐笔累加并与原件所列余额、跨页结转、独立 `Total` 和期末余额核对。公告页不产生流水。

卡号不进入摘要。不同的卡交易参考号保留为不同指纹，同日同额的消费可以并存。重新下载导致文件字节不同的整份月结单，须有完整一致的有序明细、期初、期末和账期才可按整份重复处理。部分重叠仍按单笔证据核对。见[全虚构的受限文本 PDF](tests/fixtures/dbs-recovery/payroll-deposits.pdf) 和[回归用例](tests/posb-payroll-account.test.ts)。

当前流程及验收见 [PDF 录入核对](docs/PDF-AUTOFILL.md)。选择原件后在设备上解锁并提取。银行账单按账期排序，工资单最后处理。先预览，确认后每份原件单独暂存、核对及入账。某份失败时保留已成功的批次。文件密码只传给本次本机解码，凭证和备份保留原始字节。

首次采用原件期初余额需用户明确勾选。相同机构、来源账户及币种可复用唯一已确认的账户选择。已知期初、逐笔余额、跨页结转或印刷合计冲突需处理。单列无符号金额须与独立的逐笔余额变化绝对值相同。明确的正负号和借贷标识不得为消除差额而翻转。

紧凑工资单需要一页、明确的币种、发薪日、工作月份、已知项目和可核对的应发、扣款及实发。缺少银行参考号时，关联需要所选账户下唯一的同日、同币种、同净额工资流水。工资单不能单独增加现金收入。

## Historical Level 1 demo

Level 1 captures bytes locally, hashes with SHA-256 before decoding, validates normalized formats and stages a pending batch. One batch accepts up to 24 files and each file is limited to 4 MiB. Bank CSV accepts up to 250 records per file. No network upload occurs. Demo backups retain structured evidence, hash, file name, parser version, import time, observation range and file/row locators. Original binaries are not retained. Retained format, bytes ownership, encryption and access are separate production decisions.

| Parser / recognized format | Status |
| --- | --- |
| `aurum-bank-v1` | Normalized CSV with institution, account, required bank reference, transaction date, posted date, optional value date, currency, signed amount, explicit type, description, counterparty and transfer reference. Stable bank reference and SHA-256 address different duplicate classes. Row locator Rn is logical CSV record index after the header. |
| `aurum-payroll-v1` | Normalized JSON. P1 locates the filed payslip. Gross and net must reconcile exactly with line items. Historical work months and precision retained. |
| `aurum-balance-v1` | Normalized JSON with institution-reported period, opening and closing. Values are independent evidence, never auto-adjustment inputs. |
| PDF, image | Hash and retain metadata; report extraction unavailable. Renamed sample PDF is covered by regression. No OCR or cross-format matching claim. |
| DBS/POSB, OCBC Wealth, SMRT, Tiger, Moomoo source-native documents | Coverage depends on the verified layout. See the bank workflow above and individual adapters below. |
| Excel and OCR/AI | Design boundary only. No provider or OCR service in use. |

Synthetic fixtures live under `tests/fixtures/round3/`. Downloadable examples in `public/samples/` use synthetic institution codes. `finance/evidence.ts` is the adapter boundary. Separate staged and confirmed status allows the user to preview without affecting balances. Mixed outcomes preserve valid staged documents and show failed files for selection and retry. Same bytes under a different name create no new document. Overlapping statements reuse the same provider-key event or show a conflict if the records differ. Earlier CSV remains an explicit compatibility workflow with the original heuristics.

File processing runs sequentially in the browser with per-file progress. A general background task runner, encrypted blobs, provider-native PDF/Excel, screenshot extraction, cross-format extraction equivalence and durable retry queues remain future work. `tests/evidence.test.ts` and the browser evidence flow verify the implemented path.

## V0.2.4 text PDFs and image observations

PDF.js reads born-digital PDF text with page and XY coordinates. The parsers check issuer/title and supported column labels. They recover ordered columns from each page header and associate cells by coordinates. The independently generated PDF fixtures exercise compressed content and a repeated second-page table header.

| Layout | Retained fields and behavior |
| --- | --- |
| DBS/POSB Statement of Account | Distinct transaction, posting and optional value dates, original reference, signed debit/credit, reported running balance, and page/row/Y. Explicit statement range, opening and closing. Check every equation and report closing discrepancy without rounding it away. If any equation fails, hold the file's bank rows while preserving the report. |
| OCBC Wealth Report | Summary positions alone remain evidence. A verified deposit activity table produces cash movements and a monthly statement check. |
| SMRT Payslip | Work periods, overtime fields, arrears, deduction, gross, net and bank reference. Gross and net must reconcile. Only a matching bank event posts wages, once. |
| Image observation | Optional local Tesseract CLI for the labelled synthetic receipt shape. Import the PNG and generated JSON together or separately. JSON identifies the exact raw image SHA-256. An observation attaches to a uniquely sourced bank event only when account, institution, original reference, date, currency and signed amount agree. OCR alone cannot post. |
| Tiger, Moomoo, Excel, scanned statements, alternate native layouts | Unavailable in this release. No provider-native sample or coverage claim. |

The PDF worker is bundled and same-origin. Extraction stays local, disables eval and external resource packs, and bounds file size, pages, text items and time. Unknown layouts are retained as unsupported and known malformed layouts fail validation. Browser uploads retain structured fields and hashes, without retaining source bytes. Round 3 backups retain their original format and are accepted. New optional source-location fields coexist with legacy Rn CSV locators.

Reproduce the labelled screenshot extraction with `python scripts/ocr-evidence.py tests/fixtures/round4/receipt.png`. Reproduce the PDF fixtures with `python scripts/round4-fixtures.py` using ReportLab. All samples are synthetic. Proprietary template changes and production documents need independent verification.

## Round 5 private mode

Parsing remains client-side through the same bounded adapters and is confirmed through the Worker. Parsed evidence is revisioned. Stored PDF, PNG and JPEG originals are separately encrypted after a valid signed upload, with a retry path and an explicit failure if originals could not be stored. Limit is 256 KiB per original. No real statement corpus was used. Tiger and Moomoo statement parsing and automatic browser OCR remain pending. See [API](API_SPEC.md).

## 标准 JSON 交换

[版本、字段、来源及录入流程](docs/EXCHANGE-0.1.md) 说明 POSB、OCBC、SMRT 和 Tiger 数据包。预览及确认均校验完整的输入，确认阶段重新对照最新账本版本。

## 银行 PDF 核心验收

按发行机构标记、表头语义和列位置识别存款流水表。源文件指纹用于找到同一份原件，结构化数据另有确认指纹。新证据与已有流水逐笔核对。按版本公开真实版式、提取和对账分母。 [验证记录](docs/BANK-PDF-VALIDATION.md)

当前浏览器通过同源资源运行 PDF.js 和 Tesseract.js。在选择 PDF、CSV 或图片时，本地生成预览。图片和扫描 PDF 的英文识别文字仅在预览中显示。用户确认后，私人工作区仍使用既有 Worker 权限、账本版本校验和加密原件库。静态构建可独立托管演示和本机核验入口。普通凭证文件上限 4 MiB，图像 PDF 的本机 OCR 上限四页。 [开发状态与边界](docs/IMPORT-PROGRESS.md)

## 扫描件核验

Tesseract 的词框在设备内转换为银行解析器的行列坐标。可入账候选需要可信数字、原件币种、日期与方向、完整的每笔原件余额及期初期末对账。独立输入的原件流水笔数和期初、期末余额必须一致，核对记录随原件保存。识别不足的扫描保留文字参考和原件。OCR 不创建独立账本。

## Deposit tables and wallet exports

UOB deposit tables require positive issuer evidence, compatible column geometry, a supported currency and bank reconciliation. A native UOB transaction export requires a running balance. A transaction export alone does not certify a full statement period. Exclude card statements, loan accounts and conflicting issuers. OCR candidates remain subject to review. Support for an extracted layout does not establish coverage of all bank products or real scans.

The UTF-8 Alipay and WeChat Pay CSV adapters require recognized issuer metadata, distinct columns and a CNY cash account at the corresponding provider. Only supported completed transactions funded by the wallet balance are eligible. A nickname alone cannot bind an account. Distinct order IDs survive on the same day even when amounts match. Card-funded payments, ambiguous directions, incomplete orders, refunds and unsupported statuses stay outside the ledger with record numbers and reasons. The server parses original bytes again. Check all exclusions against the original and any funding bank, including partially accepted files. There is no Chinese screenshot or XLSX adapter in this change.
