import { strings } from "./ui/strings.js";
import { validateHuntConfig } from "./race-config.js";
import { parseQrPayloadUrl } from "./qr-payload.js";
import {
  processStartQr,
  processStationQr,
  HuntEngineError
} from "./race-engine.js";
import {
  loadParticipantSession,
  saveParticipantSession,
  resetParticipantSession
} from "./participant-store.js";
import {
  validateStoredSession
} from "./race-state.js";
import {
  createParticipantViewModel,
  formatDuration,
  formatTimestamp
} from "./participant-view.js";
import { createElapsedTicker, syncElapsedTicker } from "./elapsed-ticker.js";
import { CameraScannerError, createCameraScanner } from "./camera-scanner.js";
import { createStatusNotification } from "./status-notification.js";
import { getSuccessfulEventMessage } from "./participant-notifications.js";
import { registerServiceWorkerUpdates } from "./service-worker-updates.js";
import {
  createResultPngBlob,
  downloadResultPng,
  shareResultOrDownload
} from "./result-export.js";

const elements = {
  notification: document.querySelector("#notification"),
  completionConfetti: document.querySelector("#completion-confetti"),
  updateNotice: document.querySelector("#update-notice"),
  updateMessage: document.querySelector("#update-message"),
  updateApplication: document.querySelector("#update-application"),
  welcomeView: document.querySelector("#welcome-view"),
  stateLabel: document.querySelector("#state-label"),
  welcomeText: document.querySelector("#welcome-text"),
  huntLogoContainer: document.querySelector("#race-logo-container"),
  huntLogo: document.querySelector("#race-logo"),
  participantAction: document.querySelector("#primary-action"),
  runningSecondaryActions: document.querySelector("#running-secondary-actions"),
  completedSecondaryActions: document.querySelector("#completed-secondary-actions"),
  participantDetails: document.querySelector("#participant-details"),
  storedSessionWarning: document.querySelector("#stored-session-warning"),
  storedSessionWarningMessage: document.querySelector("#stored-session-warning-message"),
  resetCorruptSession: document.querySelector("#reset-corrupt-session"),
  runningView: document.querySelector("#running-view"),
  completedView: document.querySelector("#completed-view"),
  huntName: document.querySelector("#race-name"),
  elapsedDuration: document.querySelector("#elapsed-duration"),
  completedCount: document.querySelector("#completed-count"),
  timeLimitCountdown: document.querySelector("#time-limit-countdown"),
  runningProgressCard: document.querySelector("#running-progress-card"),
  progressBar: document.querySelector("#progress-bar"),
  progressFill: document.querySelector("#progress-fill"),
  stationOverview: document.querySelector("#station-overview"),
  scanHistory: document.querySelector("#scan-history"),
  finalDuration: document.querySelector("#final-duration"),
  finalCount: document.querySelector("#final-count"),
  completedTimeLimit: document.querySelector("#completed-time-limit"),
  completedProgressBar: document.querySelector("#completed-progress-bar"),
  completedProgressFill: document.querySelector("#completed-progress-fill"),
  stationOverviewDetails: document.querySelector("#station-overview-details"),
  scanHistoryDetails: document.querySelector("#scan-history-details"),
  scannerDialog: document.querySelector("#scanner-dialog"),
  scannerVideo: document.querySelector("#scanner-video"),
  scannerStatus: document.querySelector("#scanner-status"),
  resetDialog: document.querySelector("#reset-dialog"),
  resetWarning: document.querySelector("#reset-warning")
};

function initializeStaticText() {
  const textBySelector = new Map([
    ["#state-label", strings.stateReady],
    ["#welcome-text", strings.welcomeDefault],
    ["#primary-action", strings.scanButton],
    ["#update-application", strings.updateAction],
    ["#reset-corrupt-session", strings.resetCorruptSession],
    ["#elapsed-label", strings.elapsedTime],
    ["#station-overview-title", strings.stationOverviewShow],
    ["#scan-history-title", strings.scanHistoryShow],
    ["#final-duration-label", strings.totalDurationLabel],
    ["#download-result", strings.resultDownload],
    ["#reset-running", strings.resetButton],
    ["#reset-completed", strings.resetButton],
    ["#scanner-title", strings.scannerTitle],
    ["#scanner-cancel", strings.scannerCancel],
    ["#reset-title", strings.resetQuestion],
    ["#reset-warning", strings.resetWarning],
    ["#cancel-reset", strings.cancel],
    ["#confirm-reset", strings.confirmReset]
  ]);
  for (const [selector, text] of textBySelector) {
    document.querySelector(selector).textContent = text;
  }
  document.querySelector("#scanner-video")
    .setAttribute("aria-label", strings.cameraPreview);
  elements.progressBar.setAttribute("aria-label", strings.progressAccessibleLabel);
  elements.completedProgressBar.setAttribute(
    "aria-label",
    strings.progressAccessibleLabel
  );
}

let activeSession = null;
let publishedConfig = null;
let publishedConfigError = strings.configLoadError;
let storedSessionCorrupt = false;
let sessionLoadFailed = false;
let huntConfigRequest = 0;
let timeLimitTrackingTimestamp = null;
let timeLimitNotificationShown = false;
let previousView = null;
const statusNotification = createStatusNotification({
  element: elements.notification
});
let completionCelebrationTimeout = null;

function celebrateCompletion() {
  if (completionCelebrationTimeout !== null) {
    clearTimeout(completionCelebrationTimeout);
  }

  const colors = ["#e0a526", "#25816c", "#cf4b3b", "#4b78a8", "#8a5ca6"];
  const reducedMotion = globalThis.matchMedia?.(
    "(prefers-reduced-motion: reduce)"
  ).matches === true;
  const fragment = document.createDocumentFragment();
  for (let index = 0; index < 48; index += 1) {
    const piece = document.createElement("span");
    piece.className = "confetti-piece";
    piece.style.setProperty("--confetti-left", `${Math.random() * 100}%`);
    piece.style.setProperty("--confetti-start", `${Math.random() * 70}%`);
    piece.style.setProperty("--confetti-size", `${6 + Math.random() * 8}px`);
    piece.style.setProperty("--confetti-color", colors[index % colors.length]);
    piece.style.setProperty("--confetti-duration", `${1.7 + Math.random()}s`);
    piece.style.setProperty("--confetti-delay", `${Math.random() * 0.35}s`);
    piece.style.setProperty("--confetti-drift", `${Math.random() * 160 - 80}px`);
    piece.style.setProperty("--confetti-rotation", `${360 + Math.random() * 720}deg`);
    fragment.append(piece);
  }

  elements.completionConfetti.replaceChildren(fragment);
  elements.completionConfetti.hidden = false;
  completionCelebrationTimeout = setTimeout(() => {
    elements.completionConfetti.hidden = true;
    elements.completionConfetti.replaceChildren();
    completionCelebrationTimeout = null;
  }, reducedMotion ? 1200 : 3200);
}

const elapsedTicker = createElapsedTicker({
  onTick: renderLiveTimer
});

const scanner = createCameraScanner({
  videoElement: elements.scannerVideo,
  onPayload: async (payload) => {
    const accepted = await processQrPayload(payload);
    if (accepted) {
      closeScannerDialog();
    }
    return accepted;
  },
  onStatus: (code) => {
    if (code === "scan-failed") {
      elements.scannerStatus.textContent = strings.scanFailed;
    }
  }
});

function setStatus(message) {
  if (elements.scannerDialog.open && message) {
    elements.scannerStatus.textContent = message;
  }
  statusNotification.show(message);
}

function createTextElement(tagName, text, className = "") {
  const element = document.createElement(tagName);
  element.textContent = text;
  if (className) {
    element.className = className;
  }
  return element;
}

function renderStations(container, stations) {
  container.replaceChildren();
  for (const station of stations) {
    const item = document.createElement("li");
    item.className = station.completed ? "station-completed" : "station-open";

    const nameRow = document.createElement("div");
    nameRow.className = "station-name-row";
    const label = Number.isInteger(station.number)
      ? `${station.number}. `
      : "";
    nameRow.append(
      createTextElement("strong", `${label}${station.name}`),
      createTextElement(
        "span",
        station.completed ? strings.stationCompleted : strings.stationOpen,
        "station-state"
      )
    );
    item.append(nameRow);
    if (station.description) {
      item.append(createTextElement("p", station.description, "station-description"));
    }
    container.append(item);
  }
}

function renderHistory(container, history) {
  container.replaceChildren();
  for (const event of history) {
    const item = document.createElement("li");
    item.append(createTextElement(
      "h3",
      event.kind === "start" ? strings.startEvent : event.stationName
    ));
    item.append(createTextElement("p", formatTimestamp(event.timestamp)));

    if (event.sectionDurationMs !== null) {
      item.append(createTextElement(
        "p",
        strings.sectionTime(formatDuration(event.sectionDurationMs))
      ));
      item.append(createTextElement(
        "p",
        strings.totalTime(formatDuration(event.totalElapsedMs))
      ));
    }
    container.append(item);
  }
}

function renderLiveTimer(elapsedMs) {
  if (!activeSession || activeSession.status !== "running") {
    return;
  }

  elements.elapsedDuration.textContent = formatDuration(elapsedMs);
  const model = createParticipantViewModel(activeSession, Date.now());
  renderLiveCountdown(model.timeLimit, elapsedMs);

  if (timeLimitTrackingTimestamp !== activeSession.startTimestamp) {
    timeLimitTrackingTimestamp = activeSession.startTimestamp;
    timeLimitNotificationShown = Boolean(model.timeLimit?.exceeded);
  } else if (model.timeLimit?.exceeded && !timeLimitNotificationShown) {
    timeLimitNotificationShown = true;
    statusNotification.show(strings.maximumExceeded);
  }
}

function renderLiveCountdown(timeLimit, elapsedMs) {
  const maximumDurationMinutes = activeSession.configuration.maxDurationMinutes;
  const hasLimit = maximumDurationMinutes !== null && timeLimit;
  elements.timeLimitCountdown.hidden = !hasLimit;
  elements.runningProgressCard.classList.toggle(
    "overdue",
    Boolean(hasLimit && timeLimit.exceeded)
  );
  if (!hasLimit) {
    elements.timeLimitCountdown.textContent = "";
    return;
  }

  const remainingMs = maximumDurationMinutes * 60 * 1000 - elapsedMs;
  elements.timeLimitCountdown.textContent = remainingMs >= 0
    ? strings.maximumRemaining(formatDuration(remainingMs))
    : strings.maximumOverrun(formatDuration(Math.abs(remainingMs)));
}

function renderProgress(model, countElement, progressBar, progressFill) {
  countElement.textContent = strings.completedStationCount(
    model.progress.completed,
    model.progress.total
  );
  progressBar.setAttribute("aria-valuemax", String(model.progress.total));
  progressBar.setAttribute("aria-valuenow", String(model.progress.completed));
  progressBar.setAttribute(
    "aria-valuetext",
    strings.completedStationCount(model.progress.completed, model.progress.total)
  );
  progressFill.style.width = model.progress.total === 0
    ? "0%"
    : `${model.progress.completed / model.progress.total * 100}%`;
}

function renderParticipant() {
  const model = createParticipantViewModel(activeSession);
  const configuration = activeSession?.configuration ?? publishedConfig;
  const isNotStarted = model.view === "not-started";
  const isRunning = model.view === "running";
  const isCompleted = model.view === "completed";
  elements.welcomeView.hidden = model.view !== "not-started";
  elements.runningView.hidden = model.view !== "running";
  elements.completedView.hidden = model.view !== "completed";
  elements.participantDetails.hidden = isNotStarted;
  elements.runningSecondaryActions.hidden = !isRunning;
  elements.completedSecondaryActions.hidden = !isCompleted;
  elements.huntName.textContent = isNotStarted
    ? configuration?.name || strings.appTitle
    : model.huntName;
  elements.stateLabel.textContent = isNotStarted
    ? strings.stateReady
    : isRunning
      ? strings.stateRunning
      : strings.stateCompleted;
  elements.participantAction.textContent = isCompleted
    ? strings.resultShare
    : strings.scanButton;
  elements.participantAction.disabled = sessionLoadFailed || storedSessionCorrupt;
  elements.welcomeText.textContent = configuration?.welcomeText?.trim() ||
    strings.welcomeDefault;
  if (
    configuration?.logoDataUrl &&
    configuration.participantLogoEnabled !== false
  ) {
    elements.huntLogo.src = configuration.logoDataUrl;
    elements.huntLogo.alt = strings.huntLogoAlt;
    elements.huntLogoContainer.hidden = false;
  } else {
    elements.huntLogo.removeAttribute("src");
    elements.huntLogo.alt = "";
    elements.huntLogoContainer.hidden = true;
  }
  if (previousView !== model.view && isCompleted) {
    elements.stationOverviewDetails.open = false;
    elements.scanHistoryDetails.open = false;
  }
  previousView = model.view;

  if (model.view === "not-started") {
    elapsedTicker.stop();
    return;
  }

  renderStations(elements.stationOverview, model.stations);
  renderHistory(elements.scanHistory, model.history);
  if (isRunning) {
    renderProgress(
      model,
      elements.completedCount,
      elements.progressBar,
      elements.progressFill
    );
    elements.elapsedDuration.textContent = formatDuration(model.elapsedMs);
    renderLiveCountdown(model.timeLimit, model.elapsedMs);
    syncElapsedTicker(elapsedTicker, activeSession);
    return;
  }

  elapsedTicker.stop();
  elements.finalDuration.textContent = formatDuration(model.elapsedMs);
  renderProgress(
    model,
    elements.finalCount,
    elements.completedProgressBar,
    elements.completedProgressFill
  );
  elements.completedTimeLimit.hidden = !model.timeLimit;
  elements.completedTimeLimit.textContent = model.timeLimit
    ? model.timeLimit.exceeded
      ? strings.maximumExceeded
      : strings.maximumMet
    : "";
}

function participantErrorMessage(error) {
  if (error instanceof CameraScannerError) {
    return error.message;
  }
  if (!(error instanceof HuntEngineError)) {
    return strings.storageSaveError;
  }
  switch (error.code) {
    case "wrong-hunt":
      return strings.wrongHunt;
    case "unknown-station":
      return strings.unknownStation;
    case "finish-before-stations":
      return strings.earlyFinish;
    case "completed":
      return strings.completed;
    case "invalid-time":
      return strings.invalidTime;
    case "invalid-time-before-start":
      return strings.invalidTimeBeforeStart;
    default:
      return strings.invalidQr;
  }
}

async function loadHuntConfig({
  reportError = true,
  reportHuntMismatch = true
} = {}) {
  const requestId = ++huntConfigRequest;
  publishedConfig = null;
  publishedConfigError = strings.configLoadError;
  try {
    const response = await fetch("./race.config.json", { cache: "no-store" });
    if (!response.ok) {
      if (reportError && requestId === huntConfigRequest) {
        setStatus(strings.configLoadError);
      }
      return false;
    }
    const config = await response.json();
    const validation = validateHuntConfig(config);
    if (!validation.valid) {
      if (reportError && requestId === huntConfigRequest) {
        setStatus(strings.configLoadError);
      }
      return false;
    }
    if (requestId !== huntConfigRequest) {
      return false;
    }
    publishedConfig = config;
    if (!activeSession) {
      renderParticipant();
    }
    if (
      reportHuntMismatch &&
      activeSession &&
      activeSession.raceId !== config.raceId
    ) {
      setStatus(strings.newHuntPublished);
    }
    return true;
  } catch (error) {
    if (requestId !== huntConfigRequest) {
      return false;
    }
    if (error instanceof TypeError) {
      publishedConfigError = strings.offlineHuntUnavailable;
    }
    if (reportError) {
      setStatus(publishedConfigError);
    }
    return false;
  }
}

async function processQrPayload(payload) {
  if (sessionLoadFailed || storedSessionCorrupt) {
    setStatus(sessionLoadFailed
      ? strings.storageSessionLoadWarning
      : strings.corruptSession);
    return false;
  }

  const parsed = parseQrPayloadUrl(payload);
  if (!parsed) {
    setStatus(strings.invalidQr);
    return false;
  }

  try {
    if (activeSession && activeSession.status !== "not_started") {
      const previousIntermediateCount = activeSession.completedStations.filter(
        (stationId) => activeSession.configuration.stations.find(
          (station) => station.id === stationId
        )?.kind === "station"
      ).length;
      const result = await processStationQr({
        payload,
        session: activeSession,
        timestamp: Date.now()
      });
      if (result.changed) {
        await saveParticipantSession(result.session);
        activeSession = result.session;
        if (result.session.status === "completed") {
          celebrateCompletion();
        }
        const station = result.session.configuration.stations.find(
          (item) => item.id === parsed.stationIdentifier
        );
        const message = getSuccessfulEventMessage({
          result,
          station,
          previousIntermediateCount
        });
        if (message) {
          setStatus(message);
        }
        renderParticipant();
      } else {
        const startId = activeSession.configuration.stations.find(
          (station) => station.kind === "start"
        )?.id;
        setStatus(parsed.stationIdentifier === startId
          ? strings.startAlreadyUsed
          : strings.duplicateStation);
      }
      return true;
    }

    if (!publishedConfig) {
      throw new HuntEngineError(
        "config-unavailable",
        publishedConfigError
      );
    }
    const result = await processStartQr({
      payload,
      config: publishedConfig,
      timestamp: Date.now()
    });
    await saveParticipantSession(result.session);
    activeSession = result.session;
    renderParticipant();
    const startStation = result.session.configuration.stations.find(
      (station) => station.kind === "start"
    );
    const message = getSuccessfulEventMessage({
      result,
      station: startStation,
      previousIntermediateCount: 0
    });
    if (message) {
      setStatus(message);
    }
    return true;
  } catch (error) {
    const message = error.code === "config-unavailable"
      ? error.message
      : participantErrorMessage(error);
    setStatus(message);
    return false;
  }
}

function hasQrPayloadMarkers(locationLike) {
  const url = new URL(locationLike.href);
  return url.searchParams.has("race") ||
    url.searchParams.has("station") ||
    url.hash.startsWith("#secret=");
}

function removeQrPayloadFromAddressBar() {
  const url = new URL(window.location.href);
  url.searchParams.delete("v");
  url.searchParams.delete("race");
  url.searchParams.delete("station");
  if (url.hash.startsWith("#secret=")) {
    url.hash = "";
  }
  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
}

async function openScanner() {
  elements.scannerStatus.textContent = strings.cameraStarting;
  try {
    elements.scannerDialog.showModal();
    await scanner.start();
  } catch (error) {
    const message = error instanceof CameraScannerError
      ? error.message
      : strings.cameraUnavailable;
    elements.scannerStatus.textContent = message;
    setStatus(message);
  }
}

function closeScannerDialog() {
  scanner.close();
  if (elements.scannerDialog.open) {
    elements.scannerDialog.close();
  }
}

function openResetDialog() {
  elements.resetWarning.textContent = storedSessionCorrupt
    ? strings.corruptSessionResetWarning
    : strings.resetWarning;
  elements.resetDialog.showModal();
}

async function resetHunt() {
  try {
    await resetParticipantSession();
    activeSession = null;
    storedSessionCorrupt = false;
    sessionLoadFailed = false;
    elements.storedSessionWarning.hidden = true;
    elements.resetCorruptSession.hidden = true;
    elements.participantAction.disabled = false;
    elapsedTicker.stop();
    timeLimitTrackingTimestamp = null;
    timeLimitNotificationShown = false;
    renderParticipant();
    void loadHuntConfig();
    statusNotification.dismiss();
  } catch {
    setStatus(strings.storageResetError);
  }
}

function updateHistorySummary(details, showText, hideText) {
  details.querySelector("summary").textContent = details.open
    ? hideText
    : showText;
}

elements.stationOverviewDetails.addEventListener("toggle", () =>
  updateHistorySummary(
    elements.stationOverviewDetails,
    strings.stationOverviewShow,
    strings.stationOverviewHide
  )
);
elements.scanHistoryDetails.addEventListener("toggle", () =>
  updateHistorySummary(
    elements.scanHistoryDetails,
    strings.scanHistoryShow,
    strings.scanHistoryHide
  )
);
updateHistorySummary(
  elements.stationOverviewDetails,
  strings.stationOverviewShow,
  strings.stationOverviewHide
);
updateHistorySummary(
  elements.scanHistoryDetails,
  strings.scanHistoryShow,
  strings.scanHistoryHide
);

async function exportResult(share) {
  try {
    const blob = await createResultPngBlob(activeSession);
    if (!share) {
      downloadResultPng(blob);
      setStatus(strings.resultDownloadSuccess);
      return;
    }
    const result = await shareResultOrDownload(blob);
    if (result === "shared") {
      setStatus(strings.resultShareSuccess);
    } else if (result === "unavailable") {
      setStatus(strings.resultShareFallback);
    }
  } catch {
    setStatus(strings.resultExportError);
  }
}

elements.participantAction.addEventListener("click", () => {
  if (activeSession?.status === "completed") {
    exportResult(true);
  } else {
    openScanner();
  }
});
document.querySelector("#scanner-cancel").addEventListener("click", closeScannerDialog);
elements.scannerDialog.addEventListener("cancel", () => scanner.close());
elements.scannerDialog.addEventListener("close", () => scanner.close());
document.querySelector("#reset-running").addEventListener("click", openResetDialog);
document.querySelector("#reset-completed").addEventListener("click", openResetDialog);
document.querySelector("#cancel-reset").addEventListener("click", () => {
  elements.resetDialog.close();
});
document.querySelector("#confirm-reset").addEventListener("click", async () => {
  elements.resetDialog.close();
  await resetHunt();
});
elements.resetCorruptSession.addEventListener("click", openResetDialog);
document.querySelector("#download-result").addEventListener("click", () => {
  exportResult(false);
});
initializeStaticText();

async function initializeParticipant() {
  const hasPayload = hasQrPayloadMarkers(window.location);
  try {
    const storedSession = await loadParticipantSession();
    if (storedSession) {
      if (!validateStoredSession(storedSession)) {
        storedSessionCorrupt = true;
        elements.storedSessionWarning.hidden = false;
        elements.storedSessionWarningMessage.textContent = strings.corruptSession;
        elements.resetCorruptSession.hidden = false;
        elements.participantAction.disabled = true;
        setStatus(strings.corruptSession);
      } else {
        activeSession = storedSession;
        renderParticipant();
      }
    }
  } catch {
    sessionLoadFailed = true;
    elements.storedSessionWarning.hidden = false;
    elements.storedSessionWarningMessage.textContent =
      strings.storageSessionLoadWarning;
    elements.participantAction.disabled = true;
    setStatus(strings.storageLoadError);
  }

  if (activeSession) {
    void loadHuntConfig({
      reportError: false,
      reportHuntMismatch: !hasPayload
    });
  } else if (!sessionLoadFailed && !storedSessionCorrupt) {
    await loadHuntConfig({ reportError: !hasPayload });
  }
  if (!activeSession) {
    renderParticipant();
  }
  if (hasPayload) {
    await processQrPayload(window.location.href);
    removeQrPayloadFromAddressBar();
  }
}

elements.updateMessage.textContent = strings.updateAvailable;
registerServiceWorkerUpdates({
  noticeElement: elements.updateNotice,
  messageElement: elements.updateMessage,
  updateButton: elements.updateApplication,
  onError: setStatus
});
window.addEventListener("online", () => {
  if (activeSession || !publishedConfig) {
    void loadHuntConfig({ reportError: !activeSession });
  }
});

initializeParticipant();
