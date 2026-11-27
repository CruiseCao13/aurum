# Aurum

A single-user wealth management PWA prototype. Version 0.1 uses synthetic data and a mock entry screen.

## Run locally

Requires Node.js 24.

```sh
npm ci
npm run build
npm run preview -- --host 0.0.0.0 --port 3000
```

Open http://localhost:3000 and choose **Enter demo**. For hot reload use `npm run dev`. The production build supports offline reopening after one successful visit. Installation behavior depends on the browser and requires HTTPS when served outside localhost.

## Verify

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

To use installed Chromium, set `CHROMIUM_PATH=/usr/bin/chromium` instead of downloading Playwright Chromium. The E2E suite starts the built app on port 3000 when the port is free. With the preview running, generate evidence with `node tests/screenshots.ts`. Set `EVIDENCE_DIR` to choose where the PNG files are written.

## Product state

The demo covers navigation, net worth and chart detail, account CRUD with soft archival, reviewed manual entry and reversal, disconnected market fixtures, persistent settings and versioned JSON export. The browser stores records locally. Use synthetic data only. See [architecture and data policy](ARCHITECTURE.md), [notices](THIRD_PARTY_NOTICES.md) and [release history](CHANGELOG.md).
