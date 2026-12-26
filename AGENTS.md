# Agent instructions

## Project context and requirements

- Read `AGENTS.md` first. Before modifying code, identify and read the relevant sections of `docs/REQUIREMENTS.md` and `docs/IMPLEMENTATION_PLAN.md`. Read those documents in full when implementing a new phase or making architectural changes. Implement only the assigned scope or phase. Never silently change requirements.
- Use vanilla JavaScript, HTML, CSS, and browser-native APIs. Minimize dependencies and prefer MIT-licensed packages. Document all dependency licenses.
- User-facing text, errors, PDFs, and PNGs: German. README, technical docs, code identifiers, comments, and tests: English. Centralize German UI strings.
- No backend, server-side database, login, tracking, analytics, geolocation, or transmission of participant progress. Race configuration is a static JSON file hosted with the app. Participant progress stays in IndexedDB. Administration generation snapshots, including secrets, may be stored locally in a separate IndexedDB store; never publish them.
- Participant entry is a START QR URL. Validate race IDs, station secrets, and hashes. START is distinct from intermediate and FINISH QRs. Never put raw station secrets in publicly hosted `race.config.json`. Do not assume static hashes prevent sharing or intentional client-side tampering.
- All newly generated race IDs and station secrets must use Web Crypto secure randomness. Changes to race identity or station definitions that require regeneration must create consistent new IDs, secrets, and QR payloads. Presentation-only changes (such as logo placement) must not automatically regenerate IDs, secrets, or QR payloads. Do not silently replace a previously saved generation.
- Service worker must cache the app shell and privacy/imprint pages, preserve an active local race snapshot, and not serve stale published config for a new race. Offline launch from an external camera app is not guaranteed and requires real-device testing.
- Noindex on every HTML route, appropriate `robots.txt`, no sitemap. This is not access control.
- Accessible UI with WCAG 2.2 AA as target. Mobile-first participant experience, desktop-first administration experience.

## Backward compatibility and data integrity

- Preserve compatibility with existing published race configurations, QR payloads, locally stored participant progress, and administration generation snapshots wherever possible.
- Do not invalidate existing QR codes through presentation-only changes.
- Keep generated QR artifacts consistent with their corresponding race configuration and stored generation snapshot.
- When changing persisted data structures, implement backward-compatible handling or an explicit migration. Never silently discard stored race generations or participant progress.
- Do not expose station secrets in public configuration, logs, or error messages.

## Tests and verification

- Add or update automated tests for changed behavior, including relevant unit and functional workflows. Reuse existing test infrastructure and keep tests repeatable; document commands in README.
- Run focused tests during development. Run the complete test suite before releases or when changes affect shared application behavior.
- Do not introduce a new test framework unless necessary. Do not repeat successful tests without intervening relevant code changes.
- Never claim physical-device, browser, or offline tests unless actually executed. Report tests not run and any remaining risks.

## Efficient development workflow

For focused implementation tasks:

1. Read `AGENTS.md` and identify relevant requirements and plan sections.
2. Identify the smallest affected code surface and its dependencies.
3. Inspect only relevant files unless wider analysis is necessary.
4. Preserve existing architecture, security, and behavior.
5. Implement the smallest complete change without unrelated refactoring.
6. Run focused tests and fix relevant failures.
7. Update only affected requirements, traceability, and technical documentation.
8. Run full regression tests before releases or after changes to shared behavior.
9. Check the diff for unintended changes.
10. Provide a concise report of changes, assumptions, tests, failures, and remaining risks.

Do not repeatedly analyze the entire repository unless the task requires architectural changes. Prefer existing utilities and dependencies. Do not introduce abstractions without a clear need. Work in small, reviewable changes.