# Evidence and import

Level 1 captures bytes locally, hashes with SHA-256 before decoding, validates normalized formats and stages a pending batch. One batch accepts up to 10 files and each file is limited to 256 KiB. Bank CSV accepts up to 250 records per file. No network upload occurs. Demo backups retain structured evidence, hash, file name, parser version, import time, observation range and file/row locators. Original binaries are not retained. Retained format, bytes ownership, encryption and access are separate production decisions.

| Parser / recognized format | Status |
| --- | --- |
| `aurum-bank-v1` | Normalized CSV with institution, account, required bank reference, transaction date, posted date, optional value date, currency, signed amount, explicit type, description, counterparty and transfer reference. Stable bank reference and SHA-256 address different duplicate classes. Row locator Rn is logical CSV record index after the header. |
| `aurum-payroll-v1` | Normalized JSON. P1 locates the filed payslip. Gross and net must reconcile exactly with line items. Historical work months and precision retained. |
| `aurum-balance-v1` | Normalized JSON with institution-reported period, opening and closing. Values are independent evidence, never auto-adjustment inputs. |
| PDF, image | Hash and retain metadata; report extraction unavailable. Renamed sample PDF is covered by regression. No OCR or cross-format matching claim. |
| DBS/POSB, OCBC Wealth, SMRT, Tiger, Moomoo source-native documents | Institution-specific extraction unavailable. A new adapter must output the normalized envelope with source locators and pass its own fixtures. |
| Excel and OCR/AI | Design boundary only. No provider or OCR service in use. |

Synthetic fixtures live under `tests/fixtures/round3/`. Downloadable examples in `public/samples/` use synthetic institution codes. `finance/evidence.ts` is the adapter boundary. Separate staged and confirmed status allows the user to preview without affecting balances. Mixed outcomes preserve valid staged documents and show failed files for selection and retry. Same bytes under a different name create no new document. Overlapping statements reuse the same provider-key event or show a conflict if the records differ. Earlier CSV remains an explicit compatibility workflow with the original heuristics.

File processing runs sequentially in the browser with per-file progress. A general background task runner, encrypted blobs, provider-native PDF/Excel, screenshot extraction, cross-format extraction equivalence and durable retry queues remain future work. `tests/evidence.test.ts` and the browser evidence flow verify the implemented path.
