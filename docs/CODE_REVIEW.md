# Code and Architecture Review

Review target: `f888a2e` (`logo in QR code`), branch `main`, reviewed 2026-12-26. Scope: release readiness for version 1.0. This review does not modify application code.

## 1. Executive Summary

**Release recommendation: NO-GO for public 1.0 publication.** The static, browser-only architecture is appropriate for the stated product, and the implementation has substantial unit and Playwright coverage. Operator-specific privacy/imprint content is still placeholder text, while mandatory Android/iOS, accessibility, printed-QR, and deployment checks remain outstanding. CR-02 clock ordering, CR-04 QR provenance, CR-05 maximum-duration browser coverage, and CR-06 test documentation are now resolved.

The maintenance verification was executed on 2026-12-26. The complete suite passed with Node.js v26.15.1, npm 11.21.3, Playwright 1.66.1, and Chromium 161.0.8219.4.

## 2. Architecture Assessment

The implementation follows the project constraints: static HTML/CSS and ES modules, browser-native APIs, no server-side participant state, separate participant/admin IndexedDB databases, and no production npm dependency. Responsibilities are reasonably divided among configuration, race engine/state, persistence, scanner, rendering, and export modules. Admin-generated artifacts remain local and publication is a manual operator action.

The main operational risks are browser-profile data loss or access (including locally stored station secrets), the absence of a cross-device backup, and the required manual deployment workflow. These are documented product limitations, not evidence of a backend or data-boundary violation.

## 3. Findings

### CR-01 — P1 — Operator legal pages are publication placeholders

- **File and line:** [privacy.html](privacy.html#L22), [imprint.html](imprint.html#L22)
- **Evidence:** Both pages explicitly say required operator-specific content must be completed before publication. The release checklist also records legal content as failed.
- **Impact:** Publishing without operator and hosting details leaves a stated privacy/legal release requirement unmet; the generic event-safety sentence has not been reviewed for the actual event.
- **Recommended correction:** Complete and review the privacy and imprint pages for the real operator, hosting provider/logging, local browser storage, camera use, and event context before publication.
- **Estimated effort:** M

### CR-02 — P2 — Backward clock adjustment can persist an invalid participant session

- **File and line:** [src/race-engine.js](src/race-engine.js#L69), [src/race-engine.js](src/race-engine.js#L113), [src/race-engine.js](src/race-engine.js#L134), [src/race-state.js](src/race-state.js#L106)
- **Evidence:** Station processing previously rejected timestamps before START, but did not reject timestamps earlier than the previous accepted scan. The updated session could be persisted with a negative section duration and rejected by stored-session validation after reload.
- **Impact:** If the device clock moves backward after a successful scan, a later scan can be accepted and saved with a negative section duration. Reload then classifies that saved session as corrupt and blocks normal progress.
- **Recommended correction:** Enforce nondecreasing scan timestamps before producing a changed session; on violation, show a German error and leave the previous persisted and in-memory session unchanged. Add a regression test that moves time backward between two valid station scans.
- **Resolved:** Implemented in `src/race-engine.js` and `src/race-state.js`; covered by `tests/phase3a.test.js`.
- **Estimated effort:** S

### CR-03 — P1 — Required field and accessibility verification is incomplete

- **File and line:** [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md#L57), [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md#L58), [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md#L60), [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md#L75)
- **Evidence:** The checklist marks WCAG 2.2 AA manual audit, physical Android, physical iOS, printed QR readability, and deployed GitHub Pages/noindex verification as not tested. These are explicit acceptance checks in the requirements, not optional polish.
- **Impact:** Automated Chromium coverage cannot establish camera handoff/permission behavior, real print scan reliability, assistive-technology usability, or deployed project-subpath behavior. Those are core 1.0 participant and publication risks.
- **Recommended correction:** Complete the documented release-checklist procedures on current Android and iOS devices, record device/OS/browser/date/results, perform the accessibility and print checks, and verify the deployed path and crawler-visible metadata before distributing QR codes.
- **Estimated effort:** M

### CR-04 — P2 — Vendored QR generator provenance is not established

- **File and line:** [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md#L21), [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md#L26)
- **Evidence:** The notice identifies the QR generator's author and MIT license but says its version is unknown and directs maintainers to verify the upstream release/provenance before redistribution. The release checklist marks this unresolved.
- **Impact:** The project cannot reproducibly identify the source revision corresponding to the distributed implementation, complicating license and supply-chain review.
- **Recommended correction:** Identify the matching upstream version/commit, verify the vendored file and license against it, and record immutable provenance in the notice.
- **Estimated effort:** S

### CR-05 — P2 — Administration maximum-duration workflow lacks browser acceptance evidence

- **File and line:** [docs/REQUIREMENTS_TRACEABILITY.md](docs/REQUIREMENTS_TRACEABILITY.md#L17), [docs/REQUIREMENTS_TRACEABILITY.md](docs/REQUIREMENTS_TRACEABILITY.md#L62)
- **Evidence:** Traceability says station editing is exercised in the browser but maximum-duration editing/display remains unverified. Participant countdown/overtime coverage does not verify that administration saves and generates the chosen value.
- **Impact:** A race operator could believe a limit is configured while the draft/save/generation path fails to carry it into the published race.
- **Recommended correction:** Add or execute an administration browser workflow that sets and clears a positive duration, saves/reloads the draft, generates config, and verifies the participant countdown uses the generated value.
- **Estimated effort:** S

### CR-06 — P3 — Recorded automated-test totals conflict

- **File and line:** [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md#L46), [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md#L47), [docs/REQUIREMENTS_TRACEABILITY.md](docs/REQUIREMENTS_TRACEABILITY.md#L10)
- **Evidence:** The maintenance run now provides a single consistent record: 108 unit tests and 12 browser tests on 2026-12-26.
- **Impact:** Release reviewers cannot determine which test run and coverage count the status documents describe.
- **Recommended correction:** Rerun the documented full command in a configured environment and update both documents from the same result, including tool/browser versions and date.
- **Resolved:** The complete suite was rerun and the counts and versions are consistent in the release checklist and traceability matrix.
- **Estimated effort:** S

## 4. Security Assessment

The reviewed design keeps raw station secrets out of public configuration, stores generation snapshots separately from participant progress and local drafts, and places QR secrets in URL fragments. Generation uses Web Crypto randomness and SHA-256 commitments. The QR/logo path validates file type, size, signatures, and image decoding. Application-rendered station content uses text nodes rather than HTML parsing. No backend, participant upload, analytics, or external runtime service was found in the reviewed paths.

Local admin IndexedDB is not an encrypted secret store: anyone with access to that browser profile can access generated secrets. QR sharing, local storage tampering, and clock manipulation are explicitly outside anti-cheat guarantees. These limitations are documented and consistent with the requirements; protect secret-bearing PDFs/QR files until distribution.

## 5. Offline and Persistence Assessment

The service worker precaches the app shell and legal pages, does not cache `race.config.json`, and uses the participant's validated configuration snapshot for an active offline session. Participant writes are transactional, and corrupt sessions are retained for explicit user action rather than silently deleted. Admin generation snapshots have version/relationship checks and atomic replacement coverage documented in the tests.

The remaining evidence gap is actual installed-device behavior and browser-process restart/storage retention. Browser storage eviction remains an inherent risk, and an external camera app's offline handoff is explicitly not guaranteed. CR-02 has been corrected so backward clock adjustments cannot produce or persist negative section durations.

## 6. Test Assessment

The complete 2026-12-26 suite executed successfully: 108 Node unit tests and 12 Playwright browser tests passed, with no failures. The suite covers generation, QR validation and decoding, progress, timestamp ordering, persistence, exports, maximum-duration administration and countdown, offline continuation, and responsive widths. Documented gaps remain for physical cameras/devices, browser-process restart, assistive technology, print readability, and deployed hosting.

## 7. Recommended Improvements

1. Fix and regression-test monotonic event-time validation before the 1.0 release.
2. Resolve CR-01, CR-03, and CR-04 release gates before public publication.
3. Add the maximum-duration administration workflow to browser acceptance coverage and align recorded suite totals.
4. Keep release evidence current and record manual checks with the required device, browser, and date details.

## 8. Release Readiness

**Not ready for 1.0 publication.** The application architecture and automated coverage provide a solid baseline, but CR-01 and CR-03 are explicit publication gates. CR-02, CR-04, CR-05 and CR-06 are resolved and verified. Reassess after fixes and completed manual checks; do not treat noindex as access control.

## 9. Maintenance Resolution Record

| Finding | Status | Evidence |
|---|---|---|
| CR-02 — Backward clock adjustment | **Resolved** | `src/race-engine.js` rejects timestamps before START and timestamps before the previous accepted scan before creating or persisting state. `src/race-state.js` also rejects negative/finite section durations. `tests/phase3a.test.js` adds regressions for before-START, before-previous-scan, equal and increasing timestamps, persisted reload, and no negative durations. Focused run: 24 tests passed. |
| CR-04 — QR generator provenance | **Resolved** | `vendor/qrcode.mjs` was compared byte-for-byte with upstream `kazuhikoarase/qrcode-generator` tag `js2.0.4`, commit `83b7e8fe3fddd3b0368dbafd6ce56995bd25e3c8`, file `js/dist/qrcode.mjs`. SHA-256 hashes match. License and source reference are recorded in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md). |
| CR-05 — Administration duration workflow | **Resolved** | `browser-tests/administration.spec.js` now verifies positive duration draft save/reload, generated JSON propagation, participant countdown visibility, clearing, generated `null` duration, and countdown absence. Focused Playwright run passed on Chromium. |
| CR-06 — Test documentation | **Resolved** | The complete test command is rerun and its actual unit/browser counts and tool versions are recorded consistently in [RELEASE_CHECKLIST.md](./RELEASE_CHECKLIST.md) and [REQUIREMENTS_TRACEABILITY.md](./REQUIREMENTS_TRACEABILITY.md). |

This record does not resolve CR-01 or CR-03. It also does not claim physical-device, printed-QR, accessibility, or deployed-host verification.

## 10. Open Questions

- What operator, hosting, and event-specific information must appear in the final Datenschutz and Impressum pages?
- Which upstream QR Code Generator release/commit corresponds to `vendor/qrcode.mjs`?
- Which Android/iOS models and browser versions will define the supported 1.0 device matrix?
- Who will own the final deployed GitHub Pages project-path, crawler, accessibility, and printed-QR verification records?
