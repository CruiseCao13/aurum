# Aurum

A single-user wealth management PWA. The private staging edition uses Cloudflare Access, Workers, D1 and encrypted R2 originals. The default local demo uses synthetic records and a mock entry screen.

[在 iPhone 上验收月度导入](docs/MONTHLY-WORKFLOW.md) · [私人测试站](https://aurum-staging.cruisecao33.workers.dev/) · [发布检查](RELEASE_SPEC.md)

Use the root URL for the cloud ledger. The separate on-device vault and demonstration mode do not sync with it.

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

## Local demo

The demo covers navigation, net worth and chart detail, account CRUD with soft archival, reviewed manual entry and reversal, disconnected market fixtures, persistent settings and versioned JSON export. The browser stores records locally. Use synthetic data only. See [architecture and data policy](ARCHITECTURE.md), [notices](THIRD_PARTY_NOTICES.md) and [release history](CHANGELOG.md).

## Private iPhone preview

See [preview deployment and install](docs/PREVIEW.md), [brand comparisons](docs/BRAND.md) and [V0.2 status](ROADMAP.md). Preview and local export contain synthetic data only. For WebKit regression checks, install Playwright WebKit and run `AURUM_WEBKIT=1 npm run test:e2e -- --project=webkit-iphone`. A Linux WebKit run is distinct from physical iPhone Safari.

[Executed verification and renders](docs/VERIFICATION.md)

## Round 3 financial demo

Use the three bundled samples in Capture to exercise evidence upload, explicit confirmation, review and balance verification. The V0.2.1 journal is covered by domain and local SQLite tests. See [the audit and ledger](LEDGER_SPEC.md), [data model](DATA_MODEL.md), [import](IMPORT_SPEC.md), and [reconciliation](RECONCILIATION_SPEC.md).

## V0.2.4 static ZIP

After `npm ci`, run `npm run build` and `python scripts/package-static.py /path/to/aurum-v0.2.4.zip`. See [the Cloudflare upload guide](docs/PREVIEW.md) and [document evidence and acceptance](docs/ROUND4-VERIFICATION.md).

### On-device private build

`npm run build:local` builds the encrypted private workspace for an HTTPS static host. The build contains its SQLite WASM and document engines. First run creates an empty encrypted ledger and uses the same five workspace pages as the online edition. No cloud setup is required. Backups are portable .aurum files and use a password chosen during download. Existing Worker deployments use the unchanged incremental build command. [Architecture and format](ARCHITECTURE.md)

For the [PDF import walkthrough and synthetic statement checks](docs/PDF-AUTOFILL.md), use the on-device build or open `/?ledger=local` in the default build. The demonstration ledger has a separate capture flow.
