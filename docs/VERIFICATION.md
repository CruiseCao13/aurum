# V0.1 verification

Executed 2026-11-27 UTC on Cloud Linux with Node.js 24.22.3, npm 11.19.1 and system Chromium 156.0.8078.79. All records used in the run were synthetic.

| Check | Result |
| --- | --- |
| `npm run lint` | Passed |
| `npm run typecheck` | Passed |
| `npm test` | 9 passed. Exact decimal arithmetic, FX, dated valuation, transfers, broker equity, duplicate matching, timezone and persistence |
| `npm run build` | Passed. Vite emitted informational warnings about two Lucide module directives. JS 83.84 kB gzip and CSS 3.30 kB gzip |
| `npm run preview -- --host 0.0.0.0 --port 3000 --strictPort` | Started. Served the built app and manifest on port 3000 |
| `CHROMIUM_PATH=/usr/bin/chromium npm run test:e2e` | 16 passed, 8 per viewport, in 24.4 s. Desktop 1440 × 1000 CSS px and iPhone-style 390 × 844 CSS px |
| `CHROMIUM_PATH=/usr/bin/chromium node tests/screenshots.ts` | 28 PNGs generated from the built app |
| Local cold navigation to visible entry button | 387 ms desktop and 486 ms mobile emulation. Single untuned localhost samples with fresh pages, without CPU/network throttling |

The browser suite covers navigation, keyboard chart detail, preferences across reload, account CRUD, manual entry and reversal, duplicate blocking, partial repayment, corrupt storage, offline reopening and narrow/tablet reflow at 125% text size. A first browser run revealed ambiguous form control names, and a second run revealed that duplicate review hid the previous undo action. Both were fixed before the final passing run.

[Desktop captures](evidence/desktop) · [iPhone-sized captures](evidence/iphone)

Each folder contains the six primary pages in English light, dark overview, Chinese Aurum settings/overview/details/preview, invalid input and offline states. Image review checked layout, wrapping, currency formatting and key controls. The default System appearance was tested against an emulated dark OS setting. The screenshots and automation use Chromium, including for the iPhone-sized view. Physical iPhone/Safari, installation UI, screen reader use and performance under a real mobile network remain unverified. The earlier milestone review inspected upstream tests without running the upstream suites.

# V0.1.1 / V0.2 alpha.1 verification

Executed 2026-11-27 UTC on Cloud Linux with Node 24.22.3, Chromium 156.0.8078.79 and Playwright WebKit 27.2 (Linux WPE). All records, quotes, rates and files are synthetic.

| Check | Result |
| --- | --- |
| `npm run lint`, `npm run typecheck`, `npm run build` | Passed. Production HTML and manifest served on port 3000. JS 121.21 kB gzip and CSS 4.25 kB gzip. Vite logged non-fatal Lucide directive and Zod comment warnings |
| `npm test` | 14 passed, including all 9 original tests |
| `CHROMIUM_PATH=/usr/bin/chromium AURUM_WEBKIT=1 WEBKIT_PATH=… npm run test:e2e` | 36 passed in 1.0 min, 12 cases per project, using Chromium desktop 1440×1000, Chromium iPhone-sized 390×844 and WebKit iPhone-sized 390×844 |
| `npm run test:e2e -- --grep 'backup export\|corrupt data'` with the above engine settings | 6 passed in 20.9 s after aligning storage and upload limits to the same UTF-8 byte bound |
| Production screenshots | 37 raw PNGs per engine, including all six screens at both sizes, dark and Aurum, English and Chinese, error, offline, and the brand studies |

The browser suite retains the V0.1 account, navigation, privacy, persistence, money and offline regressions. Added linked duplicate checks, selected categories, multi-row CSV confirmation and whole-batch undo across reload, dated balance reconciliation, snapshot persistence, actual file download/restore, icon and standalone manifest checks, 320 px long-text and large-money cases, and pointer scrubbing. Corrupt data is kept until a deliberate replacement. Large-text navigation is tested at 320 and 768 CSS px. Full-page mobile captures show the fixed tab bar at the first viewport. The browser suite also scrolls to the last settings control and checks that it sits above that tab bar.

First finance run caught a duplicate false positive when two different links shared one cash leg. The check now compares complete pairs. Rendering review led to a compact native file trigger in place of the full-width file control.

## Observed latency

Single fresh localhost samples from the screenshot generator, measured from navigation to visible demo entry, then from a tab click to the destination heading. No network throttling or physical device involved.

| Engine and viewport | Cold start | Tab transition |
| --- | ---: | ---: |
| Chromium desktop | 449 ms | 67 ms |
| Chromium iPhone-sized | 330 ms | 67 ms |
| WebKit desktop | 148 ms | 76 ms |
| WebKit iPhone-sized | 240 ms | 88 ms |

[Browser test log](round2/browser-tests.txt) · [Recovery retest log](round2/storage-tests.txt) · [Desktop renders](round2/desktop) · [Mobile renders](round2/iphone) · [Brand comparison](round2/brands.png) · [Before / after](round2/compare.png)

A Linux WebKit execution verifies the engine. Real iPhone Safari safe-area insets, Share → Add to Home Screen, standalone runtime, user usability and human entry time still require the owner's device. The environment reports an HTTP portal without an external URL. See [the private preview options](PREVIEW.md). No external deployment was made.

[Round 3 financial foundation and evidence verification](ROUND3-VERIFICATION.md)

[Round 4 document intelligence verification](ROUND4-VERIFICATION.md)
