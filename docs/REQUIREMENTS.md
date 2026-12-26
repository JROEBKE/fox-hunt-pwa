# Schnitzeljagd PWA Requirements

This document reconciles the initial v1.0 draft with approved changes recorded in the user task history. Requirement IDs are stable traceability identifiers; assigning an ID does not itself add a product requirement. The change rationale is recorded in [REQUIREMENTS_CHANGELOG.md](./REQUIREMENTS_CHANGELOG.md), and current evidence is in [REQUIREMENTS_TRACEABILITY.md](./REQUIREMENTS_TRACEABILITY.md).

## Purpose and scope

A free, privately operated, MIT-licensed open-source QR scavenger hunt for invited individuals or teams sharing one device. Participants are anonymous. The deployment has one currently published race. The expected size is up to 20 stations, with no product-imposed hard station limit; each description is at most 250 characters. Participant UI targets modern Android and iOS; administration is desktop-oriented.

## Functional requirements

### Configuration and administration

**FR-01 — Static race configuration.** The app shall be deployable as a static PWA on GitHub Pages or equivalent HTTPS hosting. The default `race.config.json` shall be served as a static asset. A deployment supports one published race at a time.

**FR-02 — Administration and station editing.** A direct `/admin.html` route shall load the currently published configuration and provide a desktop-oriented editor for optional participant welcome text and logo, Start, intermediate, and Finish station names and descriptions, intermediate station count, and optional maximum duration. The UI shall distinguish the published configuration from the local draft. Maximum duration shall be unset or a positive integer. Station numbering shall update automatically. Default names shall be `Start`, `Station 1`, …, `Ziel`. Descriptions shall be limited to 250 characters. The generated participant view shall show all station descriptions after START. Welcome text and logo changes shall be saved with the local draft and included in generated configuration; see FR-26.

**FR-03 — Race name editing.** The administration UI shall load the published race name into an editable text input, include it in drafts, preserve it on save/load, restore the published name when changes are discarded, and reject a name that is empty after trimming.

**FR-04 — Explicit local draft management.** Administrators shall be able to explicitly save and load a validated draft in browser `localStorage`. A saved draft shall survive page reload and browser restart when browser storage is retained. The UI shall distinguish the German statuses `Ungespeicherte Änderungen`, `Entwurf gespeichert`, and `Speichern fehlgeschlagen`. Missing or corrupt drafts shall produce a German error. Loading a draft shall not silently replace unsaved edits; it shall request confirmation first.

**FR-05 — Discard and restore.** “Änderungen verwerfen” shall request confirmation, explain that unsaved changes are lost, remove the saved local draft, and restore the currently published configuration.

**FR-06 — Published-configuration conflict.** The app shall retain the published baseline used to create a saved draft. When the current published configuration differs from that baseline, administration shall show a German conflict warning and let the administrator either continue with the existing draft or load the newly published configuration. Race name, welcome text, logo, and all station fields shall participate in draft persistence.

**FR-07 — Secure race generation.** Generating a race shall validate the complete draft and create a fresh race ID plus a unique secret for every station using Web Crypto secure randomness with at least 128 bits per identifier/secret. It shall create SHA-256 commitments and an immutable generated snapshot. Every generation, including one made from an edited draft, shall use a new race ID and new station secrets; editing a draft alone shall not publish or alter the published race.

**FR-08 — Public configuration safety and validity.** The downloadable `race.config.json` shall conform to the supported schema and runtime validator, include schema version, race ID/name, optional duration, optional welcome text and logo data, station type/number/name/description, and SHA-256 commitments, and contain no raw station secrets. Unknown configuration properties shall be rejected by runtime validation. Configurations without the optional welcome text or logo fields shall remain valid and use the default participant welcome text with no logo.

**FR-09 — QR and PDF consistency.** Generation shall create one HTTPS QR payload per Start, intermediate, and Finish station. Payloads shall be versioned, identify race and station, and carry the station secret in a URL fragment rather than a request parameter. The downloadable JSON and one-QR-per-page PDF shall use the same immutable generation; downloading either shall not regenerate identifiers or secrets. If a valid race logo exists, administration shall offer an initially disabled `Logo in QR-Codes anzeigen` option, independent of the participant start-page logo. The option shall be saved with the local draft and generation snapshot, and removing the race logo shall clear and disable it. When enabled, the same centered logo rendering shall be used for administration previews and PDF output, preserve the logo aspect ratio over a white backing, keep the four-module quiet zone clear, use error correction level H, and limit the logo backing width to 15% of the QR image width. Rendering shall not change QR payload data; payloads that cannot be encoded at level H shall produce an explicit error rather than a partial or invalid QR.

**FR-10 — Manual publication.** The operator shall manually replace and publish the static race configuration and distribute its matching printed QR set. The app shall not imply that generation or download publishes the race automatically. There shall be no server-side write, account, or admin authentication flow.

### Participant experience

**FR-11 — START entry.** Scanning the START QR with a normal phone camera shall open the app and automatically start the timer on the first valid START entry. When online, no prior app launch shall be required. When opened directly before a race starts, the app shall show `Scanne den ersten QR-Code, um loszulegen.` and a camera-scan action. Offline availability is governed by FR-23.

**FR-12 — QR validation and station processing.** Subsequent scans shall be supported by the built-in scanner and normal camera-app URL entry. START, intermediate stations, and FINISH shall be distinct. First valid intermediate scans shall count; duplicate scans shall not change progress. Unknown, malformed, invalid-secret, or wrong-race QRs shall show a German error and shall not be logged as successful scans. Intermediate stations may be visited in any order; no sequence or bonus station shall be enforced.

**FR-13 — Completion gate.** FINISH shall complete the race only after every intermediate station has been successfully visited. An early FINISH shall be rejected and may be scanned again after the missing stations. Successful FINISH shall persist completed state and final duration. Once completed, no further scan shall alter or advance the race.

**FR-14 — Station-count semantics.** START shall initialize the race and timer but shall never appear in the station total or completed count. Every intermediate station shall contribute one to the total and one to completed after a successful scan. FINISH shall contribute one to the total and only become completed after successful race completion. With `N` intermediate stations, the displayed total shall be `N + 1`; progress shall be `0/(N+1)` after START, `N/(N+1)` before FINISH after all intermediate scans, and `(N+1)/(N+1)` after successful FINISH. The same semantics shall apply to all participant counters and after restoration.

**FR-15 — Authoritative live timer.** Elapsed time shall be calculated from the persisted START timestamp, not accumulated from timer ticks. While running, the displayed elapsed time shall refresh at least once per second, including after reload/restoration. After completion, the timer shall stop and display the persisted final duration.

**FR-16 — Participant progress and history.** The participant view shall show station count, elapsed/final time, START timestamp, all station names and descriptions, completed/pending state, chronological successful scan history, and section durations. START may appear in the event history but is not a countable station. The participant view shall also show a progress bar whose accessible value matches the station counter.

**FR-17 — Maximum duration.** If an optional maximum duration is set, the running timer card shall show the remaining time. After the limit, it shall show the elapsed overrun as a negative duration, use a clearly distinguishable warning presentation, and issue one temporary German status notification for that run. It shall not stop the elapsed timer or scanning. Restoring an already-overdue session shall not replay the notification. After completion, show whether the limit was exceeded; do not keep a second warning banner in the completed view.

**FR-18 — Reset.** The participant may request reset before or after completion. Reset shall require a confirmation dialog headed `Willst du wirklich von vorne beginnen?`, explain `Dein bisheriger Fortschritt geht verloren.`, and provide explicit `Nein` and `Ja` choices. A new run on that device shall require reset. Progress is local to the browser/device and is not transferred between devices.

**FR-19 — PNG result export and sharing.** A completed result shall be shareable through the browser's native share sheet when supported and shall have a separate, always-visible PNG download action. If native sharing is unavailable, show a clear German explanation and keep the PNG download action available. Result data shall not be uploaded. There shall be no result PDF export.

**FR-20 — Temporary success notification.** A single accessible participant status notification shall appear at the top center of the interface after each successful START, intermediate-station, and FINISH state transition, using the specified German messages: `Die Jagd beginnt!`; `Station 1 geschafft!`; `Station X gescannt. Weiter so!` for later stations; and `Ziel erreicht!` only after successful completion. It shall be responsive, clearly visible, and shall not permanently obstruct controls. It shall disappear after 10 seconds. A new notification shall replace the old one and restart the timeout. Use an appropriate polite ARIA live region and sufficient contrast; respect reduced-motion preferences and do not require animation. Rejected/duplicate scans and restored sessions shall not replay success notifications; notification timers shall be cleared/restarted as appropriate.

**FR-21 — Collapsible scan history.** The complete chronological scan history shall be collapsed by default and expandable/collapsible with one action using accessible native disclosure behavior where supported. Expanding it shall preserve scan records, timestamps, and section durations. It shall return to collapsed state after page reload unless explicitly reopened in that page.

**FR-22 — Legal and route navigation.** The participant UI shall place accessible `Datenschutz` and `Impressum` links in its bottom footer and shall not link to administration. The administration route shall remain accessible directly and shall have accessible legal links. Legal pages shall be available offline after successful app-shell installation.

**FR-23 — Offline operation.** After a successful online installation, the service worker shall cache the application shell and legal pages. An active participant session shall retain and use its validated local race-configuration snapshot for restore, timer, QR validation, progress, completion, reset, and result generation without requiring the published config to be online. The published `race.config.json` shall not be served from a stale cache to initialize a new race. A new START without an available current published configuration shall be rejected with a German message. First-ever offline installation and external-camera-app offline handoff are not guaranteed and require real-device verification.

**FR-24 — German failure messages.** The UI shall report failures in German for unavailable/denied camera access, malformed QR/configuration, storage read/write failures, draft operations, and result export. Failed persistence shall not be presented as successful or silently replace the last valid in-memory participant state.

**FR-25 — Persistent generated race and QR management.** Acceptance criteria:

1. After generation succeeds, save exactly one latest snapshot at `schnitzeljagd-admin` IndexedDB database version 1, object store `generated-races`, key `latest`. It includes snapshot version, generation timestamp, source draft and fingerprint, public configuration, race ID, station identifiers/secrets, and every QR payload. Show `Generierte Schnitzeljagd gespeichert` only after the IndexedDB write transaction completes.
2. On administration load, validate snapshot version/shape, source fingerprint, public config schema, and equality of station counts across public config, secrets, and QR artifacts. Verify unique and corresponding station IDs, each SHA-256 commitment against its local secret, and every parsed QR payload against the same race ID, station ID, and secret. Do not offer unsupported or inconsistent records; do not silently repair or delete them; show a German error.
3. Offer `Gespeicherte Schnitzeljagd laden` for a valid snapshot. Restoration preserves the exact saved race ID, secrets, QR payloads, public JSON, and PDF content without generating replacements, and restores the matching source draft context. Draft edits hide/invalidate currently displayed artifacts but retain the saved snapshot.
4. If a snapshot record exists, require the specified German `Abbrechen` / `Neu generieren` confirmation before starting a replacement. Persist a fully generated and validated replacement in one transaction. If generation or the transaction fails, the previous saved record remains unchanged and is not reported as replaced.
5. Show German errors for unavailable IndexedDB, open/read/write/transaction/quota failures, corrupt records, and unsupported versions. Never put secrets in public configuration, localStorage, console output, or error messages. Generated data remains local to the administrator's browser profile; anyone with access to that profile may access the station secrets.

**FR-26 — Participant presentation and race branding.** Acceptance criteria:

1. The participant view shall use one shared header showing the current state and race name. A dedicated notification area shall remain above it so notifications do not cover the primary action.
2. Administration shall allow an optional German welcome text of at most 250 characters and an optional raster logo. Accepted logo formats are PNG, JPEG, and WebP; SVG and other formats shall be rejected. A logo file shall not exceed 512 KiB. Provide preview, replace, and remove actions. Embed the accepted logo as a data URL in the generated static race configuration so it remains available offline. Do not fetch logo assets from external services.
3. Optional welcome text and logo values shall be retained in administration drafts, participate in draft fingerprints, and be validated when generating or restoring a generated snapshot. Older race configurations without these fields shall remain valid.
4. The participant view shall show the welcome text and, if configured, logo before START. If no welcome text is supplied, use the German default `Scanne den Startcode, um loszulegen.`.
5. Keep the primary action in the same layout slot across participant states: START scan before the race, QR scan while running, and native result sharing after completion. Keep PNG download as a separate completed-state action. The primary action shall remain touch-friendly and visible without overlays.
6. The station overview and scan history shall each be collapsed by default and expandable with one action. All station names, descriptions, completion states, timestamps, chronological scan events, and section durations shall remain available when expanded; neither disclosure may change or delete race data.
7. After completion, show the persisted final duration and station count, with share/download/reset actions. Do not repeat the successful completion message in the summary heading or another persistent status element.

## Non-functional requirements

**NFR-01 — Architecture and data boundaries.** Use static HTML, CSS, vanilla JavaScript, and browser-native APIs where practical. No backend, server-side database, accounts, participant-progress transmission, online leaderboard, GPS validation, or server-side race publication. Participant progress may be stored locally in IndexedDB; administration drafts may be stored in `localStorage`.

**NFR-02 — Security limitations.** Validate race IDs, station IDs/secrets, QR payloads, and SHA-256 commitments. Never publish raw station secrets. Use Web Crypto secure randomness for generated IDs and secrets. Do not claim that static hashes prevent sharing, local tampering, or clock manipulation; local data is not an anti-cheat guarantee.

**NFR-03 — Privacy and legal readiness.** Do not use login, tracking, analytics, tracking cookies, external CDN, GPS, persistent camera images, or participant data uploads. Request camera access only for active scanning and stop camera tracks when scanning ends. Describe local persistence and browser-eviction limits. All views shall link to German privacy and imprint pages, whose operator-specific content and an appropriate event-safety note must be completed/reviewed before publication. HTML routes shall include `noindex,nofollow`; `robots.txt` shall align with this and there shall be no sitemap. Direct URL access remains possible and noindex is not access control. Document that hosting providers may log visitor IP addresses.

**NFR-04 — Accessibility and device targets.** Target WCAG 2.2 AA, including accessible status/error messages and sufficient contrast. Participant layout shall be mobile-first; administration shall be desktop-oriented. Automated responsive checks shall cover viewport widths 320, 375, 390, 430, and 768 CSS pixels and assert no horizontal overflow in participant states. Manual Android and iOS checks shall cover normal-camera URL launch, integrated camera permissions, QR print readability, offline external-QR behavior, and service-worker update behavior. Record device, OS, browser version, and outcome; do not claim tests not performed.

**NFR-05 — Language and documentation.** All user-facing UI, errors, PDFs, and PNG text shall be German. README and technical documentation, identifiers, comments, and tests shall be English. Centralize German UI strings.

**NFR-06 — Dependencies and licensing.** Minimize dependencies and prefer MIT-licensed packages. Document every third-party license. Do not add a runtime package dependency unless necessary.

**NFR-07 — Automated verification.** Keep repeatable tests and commands in README. Unit tests shall cover ID generation, schema/commitments, wrong race, duplicate and order-independent scans, finish gate, timing, max duration, reset/persistence, corrupt data, and PNG export logic. Automated functional coverage shall exercise administration edit/generate/download and participant START, progress, duplicate/invalid/early FINISH, completion, restore, reset confirmation, PNG export, offline-after-install, legal links, and noindex. Add tests for each implemented workflow. Report missing test coverage rather than infer it from implementation.

**NFR-08 — Licensing.** Include the MIT `LICENSE`, an English README covering overview, features, architecture, stack, data model, QR, local setup, deployment, configuration, offline behavior, privacy/security, testing, limitations, contributing, and license, plus `THIRD_PARTY_NOTICES.md` when third-party code is present.

**NFR-09 — Deployment compatibility.** Static resources, manifest, service-worker resources, and generated QR paths shall work under a GitHub Pages project subpath as well as a root path. HTTPS is required outside localhost for service workers/camera APIs. Public static hosts must serve `race.config.json` with an appropriate JSON content type.

## Explicit exclusions

No server-side database, account, online leaderboard, GPS validation, strong anti-cheat guarantees, multi-race deployment, cross-device transfer, ordered stations, puzzle/image feature, server-side admin publication, English UI, or result PDF export.

## Open decisions and known gaps

- The exact upstream version/provenance of the vendored QR generator has not been established; see [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) and [RELEASE_CHECKLIST.md](./RELEASE_CHECKLIST.md).
- Operator-specific legal text and the required event-safety note remain to be completed and reviewed.
- The service-worker update mechanism currently uses explicit user acceptance, but automated tests cover the helper lifecycle rather than the full participant and administration browser workflows.
- The approved Phase 4 offline rule resolves the former ambiguity: published config is not cached; an active session uses its local snapshot; a new race requires an available current published config.
- Manual real-device, QR-print, accessibility, deployment/crawler, and several offline export/reset checks remain outstanding as recorded in the release checklist.
