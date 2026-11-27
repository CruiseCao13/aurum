# Third-party notices

| Shipped package | License and notice |
| --- | --- |
| React 19.3.1 | MIT · [notice](licenses/react.txt) |
| React DOM 19.3.1 | MIT · [notice](licenses/react-dom.txt) |
| Lucide React 1.81.0 | ISC and MIT for Feather-derived portions · [notice](licenses/lucide-react.txt) |

The bundled React DOM scheduler dependency also uses MIT ([notice](licenses/scheduler.txt)). Tooling package versions are recorded in `package-lock.json`. Their licenses ship with their packages. Dependency license notices must accompany redistributed software where required.

Source reviewed for architecture only. No upstream application code or assets were copied. Reuse of any AGPL implementation would require reviewing source distribution and network-use obligations before integration.

- Sure · [AGPL-3.0](https://github.com/we-promise/sure/blob/main/LICENSE)
- Ghostfolio · [AGPL-3.0](https://github.com/ghostfolio/ghostfolio/blob/main/LICENSE)
- Actual Budget · [MIT](https://github.com/actualbudget/actual/blob/master/LICENSE.txt)
- Securo · [AGPL-3.0](https://github.com/securo-finance/securo/blob/main/LICENSE)

Market and FX fixtures are synthetic. Open-source software licenses do not grant access to provider data or rights to redistribute it.

- Zod 4.6.7 · MIT · [notice](licenses/zod.txt)
- Papa Parse 5.7.1 · MIT · [notice](licenses/papaparse.txt)

## Round 4

The static build includes Mozilla PDF.js `pdfjs-dist` 5.4.624 (Apache-2.0), including its worker and [license](public/licenses/pdfjs.txt). The optional local OCR script calls a separately installed Tesseract executable. The browser bundle does not distribute Tesseract or the ReportLab/Pillow fixture-generation tools.

## Round 5 additions

`jose` 6.2.3 (MIT) verifies signed Access claims in the Worker. The pinned Wrangler 4.168.0 and Workers types 5.20261127.1 (MIT or Apache-2.0) support local binding verification. Wrangler brings Miniflare 5.20261123.1-beta (MIT) to the local integration harness. These development tools are outside the distributed static ZIP. Moomoo API documentation was consulted for wire compatibility and authentication. No broker-supplied UI assets or account data are used. Market data terms require separate acceptance before any live feed.

## Round 6 license review

`npm sbom --sbom-format spdx --omit=dev` enumerated 11 installed runtime components on Linux beyond the private Aurum project itself. No dependency or lockfile package version was added. The component declarations were MIT, ISC for Lucide, and Apache-2.0 for PDF.js. Browser builds retain the existing PDF.js license file. Re-run the inventory on the actual distribution target and review bundled notices and optional binary components before commercial distribution. Verify market-feed rights independently. No public license or ownership change is created by this review. [Portability and software assets](docs/PLATFORM_PORTABILITY.md)

V0.7 adds fflate 0.8.3 (MIT) for assembling an uncompressed ZIP of already encrypted backup segments in the browser. The shipped copy retains the [MIT notice](public/licenses/fflate.txt). The backup module has no network service or codec worker.


The V0.8 staging gate uses `@sparticuz/chromium` 158.0.0 (MIT) as a test-only dependency. Chromium and its upstream notices remain in the development package. The Worker and PWA do not distribute the CI browser.
