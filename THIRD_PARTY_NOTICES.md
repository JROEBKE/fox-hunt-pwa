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
  - Upstream project: `kazuhikoarase/qrcode-generator`
  - Upstream reference: tag `js2.0.4`, commit `83b7e8fe3fddd3b0368dbafd6ce56995bd25e3c8`
  - Package version: 2.0.4
  - Source reference: <https://github.com/kazuhikoarase/qrcode-generator/tree/js2.0.4>
  - Verified file: `js/dist/qrcode.mjs`
  - Verification: the SHA-256 hash of the vendored file matches the upstream `js/dist/qrcode.mjs` blob for tag `js2.0.4`.
  - License: MIT
  - Copyright: (c) 2009 Kazuhiko Arase
  - Vendored locally; no CDN or external runtime request.
- `vendor/jsQR.js`: jsQR QR-code decoder.
  - Version: 1.4.0
  - License: Apache License 2.0
  - License text: [vendor/JSQR-LICENSE.txt](vendor/JSQR-LICENSE.txt)
  - Used as a local fallback when the native `BarcodeDetector` API is unavailable.
  - Vendored locally; no CDN or external runtime request.

`package.json` declares no third-party production runtime dependencies. The vendored `qrcode.mjs` provenance is verified against upstream tag `js2.0.4` and commit `83b7e8fe3fddd3b0368dbafd6ce56995bd25e3c8` by byte equality.
