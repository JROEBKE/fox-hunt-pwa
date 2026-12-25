# Third-Party Notices

## Project tooling

The project uses Node.js built-in modules for the test runner and local static server:

- Node.js test runner: `node:test`
- Node.js file and HTTP modules

Node.js is external to the repository and must be licensed and distributed according to its own upstream terms.

The browser-test tooling is development-only and is not included in the production PWA:

- `@playwright/test` 1.66.1, with its `playwright` and `playwright-core` dependencies
  - License: Apache License 2.0
  - Used only by the isolated functional tests in `browser-tests/`.
  - The browser binaries are installed separately by Playwright and are not shipped with the application.

## Browser runtime dependencies

- `vendor/qrcode.mjs`: QR Code Generator for JavaScript by Kazuhiko Arase.
  - Version: not identified in the vendored source; no version metadata was retained.
  - License: MIT
  - Copyright: (c) 2009 Kazuhiko Arase
  - Vendored locally; no CDN or external runtime request.
  - Release note: verify the exact upstream release and preserve its provenance before public redistribution.
- `vendor/jsQR.js`: jsQR QR-code decoder.
  - Version: 1.4.0
  - License: Apache License 2.0
  - License text: [vendor/JSQR-LICENSE.txt](vendor/JSQR-LICENSE.txt)
  - Used as a local fallback when the native `BarcodeDetector` API is unavailable.
  - Vendored locally; no CDN or external runtime request.

`package.json` declares no third-party production runtime dependencies. The exact upstream version of `qrcode.mjs` remains an audit item because the vendored file contains no version marker and the import commit does not record one.
