# Schnitzeljagd PWA

**Status: Phase 5 automated browser functional testing.**

A privacy-first, static, open-source QR scavenger hunt PWA for invited participants. User-facing content is German; technical documentation and source code are English.

## Features

- Minimal static application shell with a PWA manifest and service worker
- German placeholder views for privacy and imprint information
- Versioned example `race.config.json`
- Config validation and race-ID mismatch validation
- `noindex,nofollow` HTML metadata and a restrictive `robots.txt`
- MIT license and dependency audit note
- Node.js built-in unit tests and isolated Playwright browser tests
- Phase 2A local draft management
- Phase 2B secure race generation, persistent local snapshots, QR previews, JSON download and printable PDF export
- Phase 3A participant session engine, QR validation, timing, IndexedDB persistence and reset
- Phase 3B mobile participant dashboard, local camera scanning, scan history, PNG results and native sharing
- Phase 4 versioned offline shell, explicit service-worker update lifecycle, stronger local session validation, and offline continuation of active races

## Architecture

The application uses static HTML, CSS, and vanilla JavaScript. Browser-native APIs are preferred. Participant progress and generated administration snapshots use separate IndexedDB databases; administration drafts use `localStorage`. None is sent to a server. The race is defined by a static `race.config.json`; public station entries contain SHA-256 commitments, not raw station secrets. The service worker, manifest, and QR URLs are relative to the application directory, including a GitHub Pages project subpath.

## Requirements

- A modern browser with ES modules, Web Crypto, IndexedDB, Service Workers, Canvas, and secure-context support (HTTPS or localhost)
- Node.js 18 or newer for the optional local server and unit tests; Node.js 20 or newer for Playwright

Phase 2B vendors the MIT-licensed QR Code Generator source in `vendor/qrcode.mjs`; the vendored file does not record an upstream package version. Phase 3B vendors `jsQR` 1.4.0 as a local Apache-2.0 fallback for browsers without the native `BarcodeDetector` API. Neither library is loaded from a CDN. `@playwright/test` is an Apache-2.0 development-only dependency for browser testing; no npm package is required by the production PWA. License and provenance details are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

PWA installation uses the bundled Fuchsjagd 192x192 and 512x512 standard icons and a 512x512 maskable icon. Their paths are relative to the application root, so they also work under a GitHub Pages project subpath.

The supplied Fuchsjagd graphics are in `assets/fuchsjagd/`. The example race embeds the official club logo as a 377 KB WebP derived at quality 1.0 from `race-logo.png` to fit the existing 512 KiB per-image limit, and embeds `qr-logo.png` as its distinct QR-center image. The decorative `illustration.png` is referenced only by the example configuration; other races do not show it unless configured. The original source PNGs remain in the asset directory. The supplied archive does not specify distribution licenses for these graphics; confirm publication rights before deploying them.

## Local setup

From the repository root:

```powershell
npm run serve
```

Open `http://127.0.0.1:8080/`.

## Administration

Open `http://127.0.0.1:8080/admin.html` for the desktop-oriented administration interface.

Phase 2A allows administrators to load the published `race.config.json`, edit Start, intermediate and Ziel station names and descriptions, change the number of intermediate stations, set an optional maximum duration, add optional participant welcome text, a participant logo, and an independent optional QR-center logo, and store local draft changes in browser storage.

The interface clearly distinguishes the published configuration from a locally edited draft. “Änderungen verwerfen” asks for confirmation before restoring the published configuration and removing unsaved and locally saved changes.

Use “Entwurf speichern” to explicitly persist current edits. “Entwurf laden” restores the saved browser draft, and “Änderungen verwerfen” asks for confirmation before removing it. The save-status indicator reports unsaved changes, successful saves, or save failures.

The editable race name is included in the local draft. When the browser is reopened, a saved draft is restored automatically. If the published `race.config.json` changed after the draft was created, the administration interface shows a German conflict warning and lets the operator continue editing the existing draft or replace it with the newly published configuration.

Administration drafts remain in browser `localStorage`; they are not transmitted to a server and are not publication data. QR generation, PDF export, race-ID regeneration and GitHub publishing are not included in Phase 2A.

### Phase 2B race generation

The administration route provides “Schnitzeljagd generieren”, QR previews, “Konfiguration herunterladen”, and “QR-Codes als PDF herunterladen”.

Generation uses `crypto.getRandomValues()` for race IDs and station secrets and `crypto.subtle.digest("SHA-256", ...)` for public station commitments. All identifiers use at least 128 bits of randomness. Every generation creates a new immutable snapshot; JSON and PDF downloads reuse that snapshot instead of regenerating identifiers.

The public JSON contains only the race ID, station metadata, and SHA-256 commitments. Each station QR contains an HTTPS URL with a versioned `v`, `race`, and `station` query payload and the secret in a URL fragment:

```text
https://<deployment>/index.html?v=1&race=<raceId>&station=<stationId>#secret=<secret>
```

Fragments are not sent to the hosting server. Static QR URLs must use the deployment origin and project path; no QR content is transmitted to an external service.

The optional participant welcome text is limited to 250 characters. Participant and QR logos must be PNG, JPEG, or WebP images no larger than 512 KiB; SVG and malformed image data are rejected. An optional QR-specific logo is independent of the participant logo, starts disabled, and falls back to the participant logo when no QR-specific image is configured. Configured logos are embedded as data URLs in the generated public `race.config.json` so they work offline without an image host. Treat both logos as public race content. The Fuchsjagd illustration is an optional bundled local image and is not shown for configurations that do not name it.

The service worker precaches the PWA icons and the supplied Fuchsjagd graphics with the versioned app shell. It continues to fetch `race.config.json` with `no-store`; a stale published configuration is not used to start a new race. Graphics embedded in an active race configuration remain available in the local participant snapshot.

Generated race snapshots are stored in the dedicated `schnitzeljagd-admin` IndexedDB database, separate from the participant database and administration drafts in `localStorage`. The versioned snapshot contains the source draft context, public config, generated IDs and secrets, and exact QR payloads. On later visits, choose “Gespeicherte Schnitzeljagd laden” to restore that generation and its matching configuration context; the app validates the schema, source fingerprint, race/station identifiers, SHA-256 commitments, and QR payload relationships before offering it. Restoring does not regenerate identifiers or payloads. JSON and PDF downloads then use the restored snapshot.

Generating while a snapshot is present requires confirmation before replacement. The new snapshot replaces the previous record in one IndexedDB transaction only after generation and validation succeed; a failed write preserves the prior snapshot. Editing the administration draft invalidates currently displayed artifacts but does not delete the saved snapshot. Browser storage can be unavailable, cleared, or evicted, and access to the browser profile can expose locally stored station secrets. The snapshot is local storage, not a backup or encrypted secret store.

| IndexedDB database | Object store / key | Stored value |
| --- | --- | --- |
| `schnitzeljagd-admin` (version 1) | `generated-races` / `latest` | Versioned immutable generated snapshot: source draft/fingerprint, generation timestamp, public configuration, station identifiers/secrets, and QR payloads |
| `schnitzeljagd-participant` | `race-sessions` / `active` | Participant progress and the validated race-configuration snapshot |

The local PDF has one A4 portrait page per station. It contains the race name, station label and name, a high-contrast QR code, and a German scanning instruction. Downloaded files are not published automatically.

The operator manually replaces `race.config.json` in the repository and distributes the matching printed QR set. The stored local snapshot does not publish or change the current race; publish the matching public JSON and keep the secret-bearing QR/PDF files private until intended distribution.

Alternative servers may be used, but HTTPS is required to test service-worker behavior outside localhost. A public static server must also serve `race.config.json` with a suitable JSON content type.

### Phase 3 participant experience

The participant entry URL is the START QR generated by Phase 2B. The engine loads `race.config.json`, verifies the QR race ID and station commitment, stores a configuration snapshot in IndexedDB, and restores active sessions after reload or browser restart.

The session model contains `not_started`, `running`, and `completed` states, persisted start/finish timestamps, completed station IDs, chronological scans, section durations, elapsed duration, and optional maximum-duration status. Only successful station scans change progress. Repeated stations and START scans are ignored. FINISH is accepted only after all intermediate stations. While running, the displayed elapsed time updates every second from the persisted start timestamp; a completed race displays its final persisted duration.

The mobile-first participant dashboard has distinct not-started, running, and completed views, a shared race header and primary-action area, and optional published welcome text/logo. START is shown as a start event in the history, not as a required station. The progress counter includes intermediate stations and FINISH only. During a race, a countdown shows the remaining configured maximum duration; after the limit, the elapsed timer continues as overtime. Station overview and chronological scan history use native disclosures and are collapsed by default. A single top-centered, accessible notification reports successful START, station, and FINISH transitions and disappears after ten seconds; notifications are not replayed when a saved session is restored.

Use “QR-Code scannen” to open the integrated camera scanner. Camera permission is requested only after this action, the rear camera is preferred, and all tracks are stopped when the scanner closes. Native `BarcodeDetector` is used when available; the locally bundled `jsQR` decoder is used as a fallback. Camera frames remain in memory and are not stored or transmitted. Camera use generally requires HTTPS or localhost. Existing external-camera URLs are supported, and the app restores a saved session before processing a newly opened QR URL.

When the configured maximum duration is exceeded, a warning is shown and the timer and scanning continue. A completed race shows its race name, final timing, start/finish timestamps, station progress, and full scan history. Privacy and imprint links are in the page footer and remain available offline after the app shell is cached. The administration route remains available directly at `/admin.html` but is not linked from the participant interface.

Completed races show a final summary and can be exported as a locally generated PNG or shared with the browser's native share sheet where file sharing is supported. If sharing is unavailable, the participant is told to use the separate PNG download action; cancelling the native share sheet does not display an error. Exported data is not uploaded.

“Schnitzeljagd zurücksetzen” is available while running and after completion. It requires confirmation and deletes only participant session data from IndexedDB; it does not delete administration drafts or replace `race.config.json`.

The local scanner requires a supported camera API and QR decoder. Actual camera permission prompts, device-specific decoding, and external camera launch behavior must be verified on current Android and iOS devices; automated tests do not substitute for physical-device testing.

## Tests

Run all unit tests:

```powershell
npm test
```

The Node suite covers configuration and administration logic, race generation and QR compatibility, persistent generation snapshot integrity/error handling/atomic replacement, participant state transitions and persistence, offline snapshots, session validation, view models, notifications, service-worker behavior, scanner API handling, and PNG/share logic.

Run repeatable browser-based functional tests with a Playwright-managed Chromium installation:

```powershell
npm install
npx playwright install chromium
npm run test:browser
```

Run unit and browser tests together:

```powershell
npm run test:all
```

On managed Windows systems where Node.js does not automatically trust the Windows certificate store, install the browser with Node's system-CA option:

```powershell
node --use-system-ca .\node_modules\playwright\cli.js install chromium
```

The Playwright configuration is isolated in `playwright.config.js`. Tests use deterministic race configuration and QR-secret fixtures from `browser-tests/`, intercept `race.config.json` only in the test browser context, and create a fresh browser context with cleared localStorage and IndexedDB for every test. They cover administration drafts/conflicts/generation, welcome-text and logo editing, reload restoration of the exact generated snapshot, replacement confirmation, JSON/PDF downloads, and participant start, timing/countdown/overtime, scan validation, finish gating, reload, offline continuation, responsive layout at target viewport widths, branding display, notifications, history disclosures, PNG export, reset, legal links, and noindex metadata. Race generation itself intentionally uses secure random identifiers; tests assert its output rather than replacing cryptographic randomness. These are browser workflow tests, not browser-process-restart, physical camera, Android/iOS, screen-reader, print-readability, or native share-sheet tests.

If a Playwright-managed Chromium download is unavailable, an installed Chromium-compatible browser can be selected with `PLAYWRIGHT_CHROMIUM_EXECUTABLE`:

```powershell
$env:PLAYWRIGHT_CHROMIUM_EXECUTABLE = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
npm run test:browser
```

Browser downloads and reports are development artifacts and are excluded from version control.

## Configuration

`race.config.json` is the public example race. Its JSON shape is documented by `schema/race.config.schema.json`. The example is marked with `isSample: true` and contains no real or usable station secrets.

## Offline and security limitations

### Offline architecture and exact behavior

The service worker installs a versioned cache containing the participant and administration HTML, the complete local JavaScript import graph, CSS, manifest, icons, locally bundled QR libraries, and the Datenschutz/Impressum pages. Same-origin shell requests are served from the active worker's cache first. A navigation containing START QR parameters uses the cached `index.html` shell while retaining the URL parameters for the app. `race.config.json` is always fetched with `no-store` and is never cached, preventing an old published race from being used to start a new race accidentally. Generated administration snapshots use a separate IndexedDB database and are not part of the service-worker cache; browser storage eviction or profile deletion can remove them.

| Scenario | Behavior |
| --- | --- |
| First-ever launch while offline | Not supported. The app shell has not been installed/cached; a new race cannot be initialized without its published configuration. |
| Previously installed PWA reopened offline | The app shell and legal pages can open offline after a successful initial online installation. |
| START QR scanned offline with no active local race | The app cannot initialize a new race because the uncached published configuration is unavailable. It shows a German message asking for a connection. |
| START QR scanned offline while a race is active | The saved session is authoritative. START does not restart the timer; it is treated as an already-used START. |
| Intermediate or FINISH QR scanned offline during an active race | The app verifies the QR against the configuration snapshot in IndexedDB, saves successful progress locally, and enforces the normal finish gate. |
| External camera app opens a QR URL offline | Not guaranteed. Android/iOS may not launch the installed PWA or hand off the URL while offline; verify on real devices. The integrated scanner is the reliable offline path after the PWA is open. |
| Reset and result export while offline | Reset is local to IndexedDB. A completed result PNG is generated locally. Native sharing is optional and may depend on the platform. |

An active race is restored from IndexedDB before any optional published-configuration check. Station validation, timing, completion, result generation, and reset use the saved race snapshot and do not require a network request. A newly fetched configuration can be noted, but it never replaces the active snapshot. After reset, the app must retrieve the current published configuration before a new START can be accepted.

### Service-worker update lifecycle

The worker pre-caches the full shell during installation. A failed precache prevents that worker version from activating. An update is installed as a waiting worker; it does not call `skipWaiting()` automatically. The participant and administration views display an explicit update action when a prior worker controls the page. Choosing it asks the waiting worker to activate; the page reloads after control changes. The active race is restored from IndexedDB, and admin drafts remain in `localStorage`. Old caches with this app's cache prefix are removed only during activation; participant and admin data are never stored in Cache Storage or deleted by cache cleanup.

The current worker uses cache-first behavior for its versioned application shell so an already-running version does not mix resources from separate deployments. The page asks the browser to check for a new worker on load and when connectivity returns. If the user does not accept an update, the current worker remains in place until the user chooses the update; normal browser update checks are still subject to browser scheduling.

### Persistence, security, and privacy

Participant transitions are written as one IndexedDB object-store transaction. The UI updates only after the transaction completes; write errors and quota failures leave the previous in-memory state active and display an error. On restore, the stored config and session invariants are checked. Corrupt records are not silently deleted or overwritten; the UI blocks new scans and offers an explicitly confirmed deletion. Browser storage can still be evicted, cleared by the user, unavailable in private modes, or manipulated on the device. Persistence is local, not a backup.

QR payloads accept only bounded versioned URLs on HTTPS (or loopback HTTP for local development), with one each of the expected query fields and a valid station path. Secrets remain in URL fragments, are not sent in the HTTP request, and are checked against SHA-256 commitments. The app does not promise anti-cheat guarantees: QR codes can be shared, the device clock can be changed, and local browser data can be manipulated. Race IDs and commitments are integrity checks, not authorization.

Station names and descriptions are rendered as text, not parsed as HTML. No analytics, tracking cookies, geolocation, camera-frame persistence, participant upload, server-side result store, external CDN, or runtime service is used. Network access is same-origin for the app and the current static race config. The hosting provider may record ordinary HTTP access logs (including IP addresses); complete and review the legal pages for the actual operator and host before publication.

The generated PDF and QR printouts necessarily contain the QR payloads and their station secrets so participants can scan them. Keep these files private until intended distribution; public `race.config.json` contains commitments only.

## GitHub Pages deployment

GitHub Pages or an equivalent HTTPS static host can serve this repository. For a published race, the operator replaces `race.config.json`, deploys it, and distributes a matching generated QR set. The application does not publish races automatically.

GitHub Pages may log visitor IP addresses. The legal views must be completed and reviewed before public use.

## Testing and manual verification

Run all automated tests and syntax-check commands:

```powershell
npm run test:all
Get-ChildItem -Recurse -Filter *.js | Where-Object { $_.FullName -notmatch '\\node_modules\\' } | ForEach-Object { node --check $_.FullName }
git -c core.whitespace=cr-at-eol diff --check
```

For browser offline verification, install/open the app once online, start a race, use the browser's offline mode, reload, scan intermediate stations and FINISH using the integrated scanner or a test payload, export the result, and reset. Also test a fresh/no-session START offline and confirm it is rejected with a German message. For update verification, publish a changed shell in a test deployment, confirm that the new worker waits, accept the update, and verify that the active race resumes and an admin draft remains. Never use a production race for destructive test reset.

For camera verification, serve the app at localhost or HTTPS, allow camera access, scan a generated START QR, scan stations including an early FINISH attempt, complete the race, download/share the PNG, cancel the scanner, and reset both a running and completed session. Confirm the preview closes and the camera indicator turns off after cancellation and successful scans.

Real-device testing of normal-camera URL launch, integrated scanner permissions and decoding, share-sheet support, QR print readability, and offline behavior is still required on current Android and iOS versions.

## Contributing

Small reviewable changes are preferred. Keep user-facing text in German and technical documentation in English. Do not add server-side administration or participant upload functionality.

## License

MIT, see [LICENSE](LICENSE). Third-party package information is recorded in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
