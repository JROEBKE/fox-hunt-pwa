# Phase 5 Release Validation Checklist

Validation update: 2026-12-26. This is local release validation only; nothing was deployed or published.

Status definitions:

- **Passed**: verified by an executed automated check or documented evidence.
- **Failed**: a known release requirement is unmet.
- **Not tested**: no sufficient evidence has been collected.

Manual-device items must include device, OS, browser version, and test date before release.

## Application and functional behavior

| Check | Status | Evidence / remaining action |
| --- | --- | --- |
| Static hosting; no backend, database server, or participant upload | Passed | Runtime code uses same-origin static fetches and browser storage only. |
| GitHub Pages project-path URLs | Passed | Manifest and worker resources use application-relative paths; generated QR URL path is tested. |
| Fuchsjagd PWA icons and graphics | Passed | Manifest references available 192x192/512x512 standard icons and a 512x512 maskable icon; browser tests verified all bundled graphics remain fetchable offline. |
| Initial online participant shell and legal routes | Passed | Local browser loaded the participant route and both legal views; deployment remains untested. |
| First-ever launch while offline is not claimed | Passed | Documented as unsupported; no race configuration is cached. |
| Offline reopening after installation | Passed | Local browser reopened the cached participant shell and both legal pages with network disabled; installed-device behavior remains untested. |
| Offline active-race restoration, scan validation, timer, and finish | Passed | Local browser restored an IndexedDB session, scanned an intermediate station and FINISH, and displayed the final count while network requests failed; deterministic unit coverage also passes. |
| Offline reset and result PNG export | Passed | Playwright offline workflow completed the race, verified the downloaded PNG signature, reset locally, and confirmed the welcome view. |
| New START without an available published config is rejected | Passed | Browser test confirmed a fresh offline START shows a German unavailable-configuration message and creates no session; config is network-only. |
| Wrong-race QR cannot mix with the saved race snapshot | Passed | Race engine and race-ID mismatch unit tests pass. |
| Corrupt session is retained until explicit confirmed deletion | Passed | Validator and persistence regression tests pass. |
| Missing database, failed read, interrupted/quota write, completion, and reset | Passed | IndexedDB API mock tests pass; browser-specific quota behavior remains untested. |
| Duplicate station scans and finish gate | Passed | Race engine regression tests pass. |
| Clean first visit registers and installs the service worker | Passed | Browser test confirmed automatic registration and shell precache. |
| Browser restart and update during an active race | Not tested | Verify in a persistent browser profile; IndexedDB restoration is covered by unit tests. |
| Administration drafts survive worker update | Not tested | Verify using an explicitly saved localStorage draft during an actual worker update. |
| Camera permission denial and scanner cleanup | Passed | Browser API mock tests pass. Real permission prompts and camera release remain device checks. |
| Privacy/imprint navigation, noindex metadata, robots, and no sitemap | Passed | Unit tests inspect all HTML routes, links, robots.txt, and absent sitemap. |
| Administration draft conflict behavior | Passed | Existing draft and published-baseline tests pass. |
| Administration maximum-duration save/reload/generation/countdown/clear | Passed | Playwright browser test sets 15 minutes, reloads the draft, verifies generated JSON, verifies the participant countdown, clears the duration, verifies generated `null`, and verifies countdown removal. |
| Participant and distinct QR logo configuration | Passed | Playwright verifies the welcome-page logo and bundled `assets/fuchsjagd/qr-logo.png` QR default, persistence, QR decoding, PDF inclusion, and restoration. Printed QR readability remains untested. |
| Participant completion celebration and completed actions | Passed | Playwright verifies one confetti celebration on successful completion only, centered `Ergebnis speichern`/`Neustart` buttons, and no celebration replay after reload. Reduced-motion and screen-reader behavior remain a manual accessibility check. |
| Mobile legal-link footer visibility | Passed | Playwright verifies the legal footer stays pinned to the bottom at a 375px viewport. Physical-device safe-area behavior remains untested. |
| Fuchsjagd welcome graphics and offline assets | Passed | Focused Playwright checks rendered the embedded default logo, verified the optional logo-off behavior, confirmed the illustration is absent from the welcome page, and fetched every remaining bundled graphic from the app-shell cache offline. |
| Legacy draft remains clean without optional branding | Passed | Unit regression test confirms default empty welcome text/no logo does not mark a legacy published configuration as changed. |
| Generated race survives administration reload and restores exact artifacts | Passed | Playwright generated a race, reloaded admin, restored the same snapshot, and compared the exact public JSON and PDF output. IDs, station secrets, and QR payloads are read from the separate generated-snapshot store. |
| Generated-snapshot integrity and failed replacement | Passed | Unit tests reject unsupported/corrupted and mismatched race/station/commitment/QR data; quota failure leaves the prior snapshot unchanged. |
| Generated secrets separated from participant data and localStorage | Passed | Unit tests verify the dedicated administration database; browser test confirms generated secrets are absent from localStorage. Public JSON contains no raw secrets. |
| Generated race across browser-process restart / storage eviction | Not tested | A page reload was tested. Verify close/reopen in a persistent profile and document that browser eviction/profile deletion can remove the snapshot. |

## Automated quality

| Check | Status | Evidence / remaining action |
| --- | --- | --- |
| Complete unit suite | Passed | `npm test`: 115 unit tests passed on 2026-12-26 with Node.js v26.15.1. Rerun after future code changes. |
| Playwright browser functional suite | Passed | `npm run test:browser`: all 15 browser tests passed on 2026-12-26 with Playwright 1.66.1 / Chromium 161.0.8219.4. |
| Generated-race persistence unit coverage | Passed | Tests cover exact snapshot restoration, public-config/schema and cryptographic/QR consistency, unsupported/corrupt data, IDB unavailability/read/open/transaction/quota errors, atomic replacement, previous-snapshot preservation, and database isolation. |
| JavaScript syntax | Passed | All project JavaScript files outside `node_modules` checked with `node --check`; repeat after future code changes. |
| Service worker runtime-module precache coverage | Passed | Test walks participant/admin static and dynamic import graphs against the worker cache list. |
| Controlled update lifecycle | Passed | Unit tests verify no first-install reload, explicit update message, and one reload after controller change. |
| Actual browser service-worker offline behavior | Passed | Local browser verified cached shell/legal navigation and offline session continuation. |
| Participant responsive layout and primary-action placement | Passed | Deterministic Chromium checks found no horizontal overflow and stable action placement at 320, 375, 390, 430, and 768 px; participant entry was visually inspected at 375 px. This is not a WCAG or device certification. |
| Actual browser update acceptance | Passed | A changed worker waited for user action; accepting updates activated v11 and later v12, reloaded the participant route, and removed the old app cache. Admin-route update acceptance remains untested. |
| Restored-race QR scan notification precedence | Passed | Playwright offline test confirmed a successful station notification replaces no published-race mismatch notice. |
| `git diff --check` | Passed | `git -c core.whitespace=cr-at-eol diff --check` completed without errors after the final edits. |
| WCAG 2.2 AA manual audit | Not tested | Check keyboard/screen-reader operation, contrast, zoom/reflow, and touch targets. |
| Physical Android test | Not tested | Use the test case below; record device, Android version, Chrome version, date, and outcome. |
| Physical iOS test | Not tested | Use the test case below; record device, iOS version, Safari version, date, and outcome. |
| QR print readability | Not tested | Print the generated PDF and test every QR at intended print size and lighting. |

## Security, privacy, and licensing

| Check | Status | Evidence / remaining action |
| --- | --- | --- |
| QR URL scheme, path, parameter cardinality, and size validation | Passed | Unit tests reject insecure, off-route, duplicate, extra, and oversized payloads. |
| Station secrets absent from public config/localStorage and not logged by app | Passed | Generated-config and browser storage checks; secrets are kept in the dedicated local administration IndexedDB snapshot and placed in QR URL fragments. |
| Untrusted station text rendered without HTML parsing | Passed | DOM construction uses `textContent`; source regression test checks for unsafe insertion APIs. |
| No analytics, tracking cookies, geolocation, CDN, or progress upload | Passed | Static source review; hosting-provider access logs remain outside app control. |
| Local storage tampering, clock changes, and QR sharing | Passed | Accepted product limitations documented; no anti-cheat guarantee is made. |
| MIT project license | Passed | `LICENSE` is present. |
| User-provided graphics distribution rights | Not tested | The supplied archive does not provide licenses or confirm publication rights; verify before deployment. |
| jsQR license and version | Passed | Local jsQR 1.4.0 with Apache-2.0 notice/license file. |
| QR Code Generator exact upstream version | Passed | `vendor/qrcode.mjs` matches upstream `kazuhikoarase/qrcode-generator` tag `js2.0.4`, commit `83b7e8fe3fddd3b0368dbafd6ce56995bd25e3c8`, file `js/dist/qrcode.mjs`, by SHA-256 comparison. MIT provenance is documented in `THIRD_PARTY_NOTICES.md`. |
| Operator-specific privacy and imprint content | Failed | Pages are placeholders; complete and legally review them before publication. |
| GitHub Pages deployment and noindex verification by crawler | Not tested | Deploy a test build, inspect project-subpath behavior and response headers/HTML; noindex is not access control. |

## Release blockers

1. Complete operator-specific Datenschutz and Impressum content and review.
2. Complete manual Android/iOS, accessibility, and printed-QR checks, including QR codes with the optional center logo. Offline reset/PNG and automated administration/participant workflows passed in Playwright; these do not substitute for physical-device checks.
3. Confirm publication rights for the supplied Fuchsjagd graphics.
4. Verify the deployed GitHub Pages project path and noindex behavior before distributing START QR codes.

## Android manual test case (not run)

| Field | Record |
| --- | --- |
| Device / model | |
| Android version | |
| Browser and version | |
| Test date | |
| Outcome / evidence | Not tested |

1. Install/open the app online, then use the native camera on a printed START QR without first opening the app; verify the correct race opens and starts once.
2. Scan intermediate QRs with the in-app scanner; verify permission denial is announced in German, permission grant works, duplicates do not advance progress, and camera tracks stop when leaving the scanner.
3. Complete all stations and FINISH; verify final duration/count, notification, scan-history disclosure, and PNG download/share.
4. With an active session and the app installed, disable connectivity; reopen the app, scan another printed station and FINISH, reset with confirmation, and generate the result image.
5. Test a service-worker update during an active race; verify draft/session data remains and the app only reloads after accepting the update.
6. Check keyboard operation, TalkBack announcements, contrast, text zoom/reflow, touch targets, and readability of plain and center-logo QR codes at intended print size.

## iOS manual test case (not run)

| Field | Record |
| --- | --- |
| Device / model | |
| iOS version | |
| Browser and version | |
| Test date | |
| Outcome / evidence | Not tested |

1. Install/open the app online, then use the native Camera app on a printed START QR without first opening the app; verify the correct race opens and starts once.
2. Scan intermediate QRs with the in-app scanner; verify permission denial is announced in German, permission grant works, duplicates do not advance progress, and camera capture stops when leaving the scanner.
3. Complete all stations and FINISH; verify final duration/count, notification, scan-history disclosure, and native sharing or PNG download fallback.
4. With an active session and the app installed, disable connectivity; reopen the app and scan another printed station and FINISH. Verify and record external-camera-to-app handoff behavior separately; it is not guaranteed by the requirements.
5. Test a service-worker update during an active race; verify session data remains and the app only reloads after accepting the update.
6. Check keyboard operation, VoiceOver announcements, contrast, text zoom/reflow, touch targets, share behavior, and readability of plain and center-logo QR codes at intended print size.
