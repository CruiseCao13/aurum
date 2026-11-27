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
