# Code and Architecture Review

Review target: `f888a2e` (`logo in QR code`), branch `main`, reviewed 2026-12-26. Scope: release readiness for version 1.0. This review does not modify application code.

## 1. Executive Summary

**Release recommendation: NO-GO for public 1.0 publication.** The static, browser-only architecture is appropriate for the stated product, and the implementation has substantial unit and Playwright coverage documented by the project. However, operator-specific privacy/imprint content is still placeholder text, mandatory Android/iOS, accessibility, printed-QR, and deployment checks remain outstanding, and QR generator provenance is unresolved. A timestamp-ordering defect can also turn a clock adjustment between station scans into a persisted session that fails validation after reload.

No new test run was possible in the review environment: `npm`/`node` are not available in the terminal. Existing test results below are reported as repository documentation, not as tests executed for this review.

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
- **Evidence:** Station processing rejects timestamps before START, but computes a section from the previous scan without rejecting timestamps earlier than that scan. The updated session is persisted by the caller. Stored-session validation later rejects decreasing scan timestamps and section durations inconsistent with scan order.
- **Impact:** If the device clock moves backward after a successful scan, a later scan can be accepted and saved with a negative section duration. Reload then classifies that saved session as corrupt and blocks normal progress.
- **Recommended correction:** Enforce nondecreasing scan timestamps before producing a changed session; on violation, show a German error and leave the previous persisted and in-memory session unchanged. Add a regression test that moves time backward between two valid station scans.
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
- **Evidence:** The checklist records 101 unit and 10 browser tests, while the traceability document records 104 unit and 11 browser tests for the same date.
- **Impact:** Release reviewers cannot determine which test run and coverage count the status documents describe.
- **Recommended correction:** Rerun the documented full command in a configured environment and update both documents from the same result, including tool/browser versions and date.
- **Estimated effort:** S

## 4. Security Assessment

The reviewed design keeps raw station secrets out of public configuration, stores generation snapshots separately from participant progress and local drafts, and places QR secrets in URL fragments. Generation uses Web Crypto randomness and SHA-256 commitments. The QR/logo path validates file type, size, signatures, and image decoding. Application-rendered station content uses text nodes rather than HTML parsing. No backend, participant upload, analytics, or external runtime service was found in the reviewed paths.

Local admin IndexedDB is not an encrypted secret store: anyone with access to that browser profile can access generated secrets. QR sharing, local storage tampering, and clock manipulation are explicitly outside anti-cheat guarantees. These limitations are documented and consistent with the requirements; protect secret-bearing PDFs/QR files until distribution.

## 5. Offline and Persistence Assessment

The service worker precaches the app shell and legal pages, does not cache `race.config.json`, and uses the participant's validated configuration snapshot for an active offline session. Participant writes are transactional, and corrupt sessions are retained for explicit user action rather than silently deleted. Admin generation snapshots have version/relationship checks and atomic replacement coverage documented in the tests.

The remaining evidence gap is actual installed-device behavior and browser-process restart/storage retention. Browser storage eviction remains an inherent risk, and an external camera app's offline handoff is explicitly not guaranteed. The backward-clock defect in CR-02 is a confirmed persistence-integrity problem distinct from those accepted storage limits.

## 6. Test Assessment

Repository documentation reports successful Node and Playwright runs on 2026-12-26, with recorded totals that conflict (CR-06). The suite descriptions show broad unit and browser coverage for generation, QR validation, progress, persistence, exports, offline continuation, and responsive widths. Documented gaps include admin maximum-duration end-to-end coverage, physical cameras/devices, browser-process restart, assistive technology, print readability, and deployed hosting.

For this review, `npm run test:all` was attempted but could not start because `npm` is unavailable; `node`, `npm`, and `npx` were not resolvable in the terminal. No tests are claimed as run by this review.

## 7. Recommended Improvements

1. Fix and regression-test monotonic event-time validation before the 1.0 release.
2. Resolve CR-01, CR-03, and CR-04 release gates before public publication.
3. Add the maximum-duration administration workflow to browser acceptance coverage and align recorded suite totals.
4. Keep release evidence current and record manual checks with the required device, browser, and date details.

## 8. Release Readiness

**Not ready for 1.0 publication.** The application architecture and automated coverage provide a solid baseline, but CR-01 and CR-03 are explicit publication gates. CR-02 can invalidate participant progress after a device clock change. CR-04 and CR-05 should also be resolved before treating licensing and the duration configuration path as release-verified. Reassess after fixes and completed manual checks; do not treat noindex as access control.

## 9. Open Questions

- What operator, hosting, and event-specific information must appear in the final Datenschutz and Impressum pages?
- Which upstream QR Code Generator release/commit corresponds to `vendor/qrcode.mjs`?
- Which Android/iOS models and browser versions will define the supported 1.0 device matrix?
- Who will own the final deployed GitHub Pages project-path, crawler, accessibility, and printed-QR verification records?
