# Participant UX Audit

## Scope and method

This is a heuristic review of the current participant interface for a non-technical smartphone user. It covers the four requested states, current markup, German UI strings, participant rendering and interaction code, and responsive styles. It is not a usability study, WCAG conformance audit, or physical-device test.

The recommendations preserve the existing race rules and capabilities: START opens the run, intermediate stations may be visited in any order, FINISH is accepted only after all intermediate stations, scan history remains available, completed results can be downloaded/shared, and reset remains available with confirmation. This document proposes UX changes only; it does not change application code or requirements.

## Summary findings

1. **Repeated instructions and labels add avoidable reading.** The not-started screen shows both an introductory sentence about scanning START and a second sentence prompting the same action. In running mode, “Verstrichene Zeit” appears in the label and is repeated inside the timer value.
2. **Technical/status details compete with the task.** The race identifier is shown prominently enough to attract attention despite not helping most participants scan the next code.
3. **Station information can dominate the mobile screen.** All stations and descriptions are rendered at once. This fulfills the requirement to show station information, but a long race can push the scan action and useful progress far apart.
4. **Success feedback is transient.** A scan notification disappears after 10 seconds, as required. The updated station state remains visible, but on a long screen the participant may not connect the brief notification with the corresponding station.
5. **Completion could be more self-explanatory after the toast expires.** The completed view correctly preserves the result, but its persistent heading is the race name and the most explicit “Ziel erreicht!” signal is temporary.
6. **Some outcomes repeat the same text in different contexts.** On reset, the persistent START prompt is also sent through the top notification. Camera startup failures can be shown both in the scanner dialog and in the central notification.

## 1. Not started

### Current experience

The welcome view shows the application title, an introductory explanation, a START prompt, and the primary camera-scan button. A stored-session warning can also appear. Legal links sit in the footer.

### Current UX problems

- The introduction (“Starte die Schnitzeljagd mit dem START-QR-Code oder scanne ihn direkt mit der Kamera.”) and prompt (“Scanne den ersten QR-Code, um loszulegen.”) repeat the same instruction.
- The button label “QR-Code scannen” does not say that the first required code is START. A novice could scan a nearby station code first and then receive an error.
- When a QR opens the application directly, the user may see loading/configuration feedback before the state settles; there is no visible explanation that a successful START scan begins the timer.
- After resetting, the same START prompt can appear both in the page and in the temporary top notification.

### Recommended changes

- Keep one short instruction and make the START-first requirement explicit.
- Keep the scan control as the single dominant action. Do not present legal navigation or secondary explanation as equally prominent.
- Explain the timer start in the instruction rather than adding a second instruction block.
- Avoid sending the persistent START prompt again as a toast after reset.

### Proposed German microcopy

- Main instruction: **„Scanne den START-QR-Code. Damit beginnt deine Zeit.“**
- Primary action: **„START-QR-Code scannen“**
- Optional short privacy reassurance, if space permits: **„Dein Fortschritt bleibt auf diesem Gerät.“**

The optional reassurance repeats an existing privacy property and should remain secondary; it is not needed to complete the scan.

### Recommended information hierarchy

1. Short welcome heading.
2. One START-first instruction, including the timer consequence.
3. Primary START scan button.
4. Existing storage/session warning, only when needed.
5. Legal links in the footer.

### Suggested interaction pattern

The normal-camera START URL should continue to start the race automatically on first valid entry. For a direct app visit, use one obvious scan action. If the user scans a non-START code before a run, keep the existing German error behavior and make the START-first requirement easy to find without adding a separate setup flow.

## 2. Race running

### Current experience

The running view shows the race name, race identifier, elapsed-time card, completed/total count, optional time-limit status, scan action, complete station overview, collapsible scan history, and reset action.

### Current UX problems

- The timer card repeats its label: the static label is “Verstrichene Zeit” and the value is rendered as “Verstrichene Zeit: HH:MM:SS”.
- The race identifier is technical and takes a line near the race name, timer, and progress, though it is styled as muted text. Most participants cannot use it to decide what to do next.
- Every station description is visible at once. With many or long descriptions, the primary scan action and progress overview become separated by a long scroll.
- “Offen” is less explicit than “Noch nicht besucht”; users may interpret it as a question or as a station that is currently available to start.
- The generic “QR-Code scannen” button does not remind users that any intermediate station can be visited next, or that FINISH is for after all stations.
- The reset action is present in the same broad page flow as normal progress. Its danger styling helps, but it is still a consequential action on a page used repeatedly while moving.
- The “Verbleibende Zeit” status can add a second time value if a maximum duration is configured; the distinction between elapsed time and remaining limit should be clear.

### Recommended changes

- Display the elapsed-time label once; show only the changing time as the value. Preserve the existing one-second refresh without announcing every tick to assistive technology.
- De-emphasize the race identifier (or omit it from the participant-facing view if operationally unnecessary); keep it available only where it supports troubleshooting.
- Keep the station names and completion states easy to scan. Use progressive disclosure for lengthy descriptions only if the existing requirement to show all descriptions after START remains satisfied and the full information is still readily available.
- Use explicit, consistent state language: “Noch nicht besucht” and “Abgeschlossen”.
- Keep scanning as the main action. Make the order-independent station rule and FINISH gate clear in concise helper text, rather than adding more buttons.
- Separate reset visually from the routine scan action and preserve its confirmation dialog.
- Label the time-limit value specifically as remaining time; avoid making it look like a second elapsed timer.

### Proposed German microcopy

- Timer label: **„Bisherige Zeit“**; value: **„00:12:34“**
- Progress example: **„2 von 6 Stationen erledigt“**
- Pending state: **„Noch nicht besucht“**
- Completed state: **„Erledigt“**
- Scan helper: **„Scanne eine beliebige Zwischenstation. Das Ziel ist nach allen Stationen dran.“**
- Time limit: **„Noch 18:20 Minuten“**; exceeded state: **„Zeitlimit überschritten“**
- Reset control: retain **„Schnitzeljagd zurücksetzen“**, with the existing explicit confirmation and loss warning.

### Recommended information hierarchy

1. Race name.
2. One elapsed-time label and large timer value.
3. Completed/total progress.
4. Primary scan action and brief next-step guidance.
5. Station names and completion state; descriptions available without obscuring task progress.
6. Time-limit status, only when configured.
7. Collapsible scan history.
8. Visually separated reset action.
9. Legal footer.

### Suggested interaction pattern

Keep the scan button reachable without requiring a long trip through station descriptions. After a successful scan, the corresponding station should visibly change to “Erledigt”; do not require the participant to open scan history to confirm progress. Preserve native history disclosure and keep it collapsed by default. Keep reset separate from repeated task actions and make the confirmation the clear final decision point.

## 3. Station successfully scanned

### Current experience

A successful state transition displays one central status notification for 10 seconds. The station overview is re-rendered with the station marked complete, and the scan history receives a timestamp and section/total durations. Duplicate and invalid scans use error/status feedback rather than a success message.

### Current UX problems

- The notification is transient and may be missed while the phone is in motion or the participant is looking at the physical station. The persistent completed state is the recovery cue, but it can be below the fold.
- A generic scan button remains the primary action after the toast disappears; there is no direct visual association between the just-scanned station and the updated item if it is out of view.
- The status notification is also used for non-success information. Some errors are repeated inside the scanner dialog and in the top notification, producing simultaneous duplicate messages.
- A duplicate scan correctly does not advance progress, but “Diese Station wurde bereits gezählt” can sound like an error rather than confirmation that no action is needed.
- The first station message and later station messages differ intentionally; ensure the brief copy does not imply a required order, since stations can be visited in any order.

### Recommended changes

- Preserve the required 10-second notification and its replacement behavior. Treat it as confirmation, not the sole indication of progress.
- Make the persistent completed state unmistakable and easy to find in the station list; avoid new persistent duplicate banners.
- Avoid presenting the same scanner failure in two live regions at once. Give the scanner-specific explanation priority while the dialog is open; use the central notification when the dialog is not the active context.
- Phrase duplicate feedback as neutral confirmation and avoid suggesting that the participant made a serious mistake.
- Keep station-success copy independent of the next station number/order. The number should identify the station, not instruct a sequence.

### Proposed German microcopy

- First successful intermediate station: retain **„Station 1 geschafft!“**
- Subsequent successful station: retain **„Station X gescannt. Weiter so!“**
- Persistent station state: **„Erledigt“**
- Duplicate scan: **„Diese Station ist bereits erledigt.“**
- Invalid code: **„Dieser QR-Code passt nicht zu deiner Schnitzeljagd.“** (Use only for the wrong-race case; retain a distinct message for malformed or unreadable codes.)
- Scanner success context, if needed: **„Gespeichert – du kannst die nächste Station scannen.“**

The final suggestion should not be added as another persistent status if the notification plus completed station state already gives sufficient confirmation.

### Recommended information hierarchy

1. One temporary success notification.
2. The updated station's persistent “Erledigt” state.
3. Current progress count.
4. Primary scan action for the next valid station.
5. History only when the participant chooses to expand it.

### Suggested interaction pattern

After a valid scan, close the scanner as it does today, show the success notification once, and update the station state and count. Do not replay success after reload. For invalid or duplicate scans, keep progress unchanged and provide one concise, context-appropriate explanation; allow the participant to scan again without introducing a recovery workflow.

## 4. Race completed

### Current experience

The completion view shows the race name as its heading, final duration, station count, start and finish times, optional time-limit status, completed station overview, collapsed scan history, PNG download, sharing, and reset. The “Ziel erreicht!” notification is temporary.

### Current UX problems

- Once the 10-second notification disappears, the heading is only the race name. A participant returning to the screen may not immediately understand that this is a completed result rather than another race state.
- The view presents start and finish timestamps, station statuses, and full history alongside the core result. This is useful detail but can compete with the total time and completion count.
- PNG download, share, and destructive reset are grouped together. The reset action is potentially high impact and can draw attention alongside the result actions.
- “Zielzeit” can be read as a target time rather than the time the participant reached the finish.
- The collapsed history is a good progressive-disclosure choice; the current labels should remain explicit about showing/hiding the full record.

### Recommended changes

- Retain the completed summary after the toast expires and give it a persistent, clear completion heading without repeating “Ziel erreicht!” in several places.
- Put total duration and completed station count first. Keep start/finish timestamps and station detail as supporting information.
- Make the result download the primary action; keep sharing secondary and reset visually separated as a destructive action. Preserve native sharing fallback and the reset confirmation.
- Use “Ziel erreicht um” or “Endzeit” for the timestamp label to avoid ambiguity.
- Keep scan history collapsed by default and do not remove or alter its timestamps or section durations.

### Proposed German microcopy

- Persistent heading: **„Dein Ergebnis“**
- Subheading or status: **„Schnitzeljagd abgeschlossen“**
- Duration label: **„Gesamtdauer“**
- Progress: **„6 von 6 Stationen erledigt“**
- Start timestamp: **„Gestartet um: 14:32“**
- Finish timestamp: **„Ziel erreicht um: 15:10“**
- Primary action: retain **„Ergebnis als PNG herunterladen“**
- Secondary action: retain **„Ergebnis teilen“**
- History disclosure: retain **„Scanverlauf anzeigen“** / **„Scanverlauf ausblenden“**
- Destructive action: retain **„Schnitzeljagd zurücksetzen“** and its confirmation.

### Recommended information hierarchy

1. Persistent completion heading and race name.
2. Total duration.
3. Completed/total station count.
4. Primary PNG download; secondary sharing action.
5. Completed station overview.
6. Start and finish timestamps.
7. Optional time-limit outcome.
8. Collapsible scan history.
9. Visually separated reset action.
10. Legal footer.

### Suggested interaction pattern

Show one event notification after successful FINISH, then leave a stable result view that identifies itself as completed. Make the common result action immediately apparent. Keep detailed scan timings available on demand, and retain a separate confirmation step before reset.

## Cross-cutting mobile and accessibility notes

- **Touch:** Existing participant buttons have a minimum height of 3.25rem; general buttons use 2.75rem. Keep controls comfortably tappable and avoid tightly packed footer links or adjacent destructive/primary actions.
- **Responsive reading:** Long race and station names already wrap. Test narrow widths with the longest supported station descriptions and high text zoom to ensure the progress card, station state labels, and scan button remain understandable without horizontal scrolling.
- **Focus and dialogs:** Preserve visible focus styling and native dialogs. Confirm that keyboard focus enters and returns from camera/reset dialogs predictably, and that closing the scanner always stops the camera.
- **Announcements:** Keep the timer out of an assertive/polite live region so it is not announced every second. Use one announcement for a successful scan and avoid duplicate simultaneous announcements for the same scanner error.
- **Contrast:** Current primary text and notification use dark teal/light backgrounds with strong contrast, and the notification uses bold text. Validate all status colors, disabled states, and focus indicators against WCAG 2.2 AA in a separate measured audit.
- **Progressive disclosure:** The collapsed scan history is appropriate. Keep the primary race task visible first; expose detailed history and secondary metadata after it, without hiding required station descriptions from participants.
- **Offline and external camera behavior:** Microcopy should not imply that a fresh START works offline or that external camera handoff is guaranteed. Preserve the existing German offline error and verify real-device behavior separately.

## Suggested review order

1. Remove duplicate instruction and timer-label text.
2. Clarify START-first wording and station pending/completed states.
3. De-emphasize the participant-facing race identifier and separate reset from routine actions.
4. Ensure a durable, unambiguous completed-result heading without duplicating the temporary FINISH notification.
5. Perform narrow-screen, text-zoom, keyboard, screen-reader, and Android/iOS checks; this heuristic audit does not claim those checks passed.
