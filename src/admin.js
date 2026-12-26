import {
  createDraftFromPublished,
  createDraftFingerprint,
  deepClone,
  DraftStorageError,
  draftsDiffer,
  loadDraftRecord,
  loadPublishedConfiguration,
  publishedConfigurationChanged,
  removeIntermediateStation,
  resetToPublished,
  saveDraft,
  setHuntName,
  setIntermediateStationCount,
  validateAdministrationDraft
} from "./admin-config.js";
import { validateHuntConfig } from "./race-config.js";
import { adminStrings } from "./ui/admin-strings.js";
import {
  generateHuntSnapshot,
  isSnapshotOutdated
} from "./race-generation.js";
import {
  AdminGenerationStoreError,
  loadGeneratedSnapshot,
  saveGeneratedSnapshot,
  validateGeneratedSnapshot
} from "./admin-generation-store.js";
import {
  createQrMatrix,
  getQrLogoDataUrl,
  renderQrToCanvas
} from "./qr-renderer.js";
import { downloadQrPdf } from "./pdf-export.js";
import { getApplicationBaseUrl } from "./qr-payload.js";
import { strings } from "./ui/strings.js";
import { readHuntLogoFile } from "./race-logo.js";
import { registerServiceWorkerUpdates } from "./service-worker-updates.js";
import {
  createHuntConfigJson,
  downloadTextFile
} from "./config-download.js";

const form = document.querySelector("#admin-form");
const stationCountInput = document.querySelector("#station-count");
const maxDurationInput = document.querySelector("#max-duration");
const huntNameInput = document.querySelector("#race-name");
const welcomeTextInput = document.querySelector("#welcome-text");
const welcomeTextCount = document.querySelector("#welcome-text-count");
const huntLogoInput = document.querySelector("#race-logo");
const participantLogoEnabledInput = document.querySelector("#participant-logo-enabled");
const huntLogoPreviewContainer = document.querySelector("#race-logo-preview-container");
const huntLogoPreview = document.querySelector("#race-logo-preview");
const qrHuntLogoInput = document.querySelector("#qr-race-logo");
const qrHuntLogoPreviewContainer = document.querySelector("#qr-race-logo-preview-container");
const qrHuntLogoPreview = document.querySelector("#qr-race-logo-preview");
const qrLogoEnabledInput = document.querySelector("#qr-logo-enabled");
const startNameInput = document.querySelector("#start-name");
const startDescriptionInput = document.querySelector("#start-description");
const finishNameInput = document.querySelector("#finish-name");
const finishDescriptionInput = document.querySelector("#finish-description");
const intermediateStationsContainer = document.querySelector("#intermediate-stations");
const draftStatus = document.querySelector("#draft-status");
const saveStatus = document.querySelector("#save-status");
const errorSummary = document.querySelector("#form-errors");
const publishedHuntId = document.querySelector("#published-race-id");
const publishedHuntName = document.querySelector("#published-race-name");

let publishedConfig = null;
let draft = null;
let storedDraftRecord = null;
let dirty = false;
let generatedSnapshot = null;
let storedGenerationSnapshot = null;
let generationRecordExists = false;
let generationStoreReady = false;
const generationStatus = document.querySelector("#generation-status");
const savedGenerationStatus = document.querySelector("#saved-generation-status");
const generationActions = document.querySelector("#generation-actions");
const qrPreviews = document.querySelector("#qr-previews");
const restoreGeneratedHunt = document.querySelector("#restore-generated-race");
const replaceGenerationDialog = document.querySelector("#replace-generation-dialog");
const generateHuntButton = document.querySelector("#generate-race");
const updateNotice = document.querySelector("#update-notice");
const updateMessage = document.querySelector("#update-message");
const updateApplication = document.querySelector("#update-application");

function getStart(draftValue) {
  return draftValue.stations.find((station) => station.kind === "start");
}

function updateParticipantLogoControl() {
  const hasLogo = Boolean(draft?.logoDataUrl);
  participantLogoEnabledInput.disabled = !hasLogo;
  participantLogoEnabledInput.checked =
    hasLogo && draft.participantLogoEnabled !== false;
}

async function getBundledQrLogoDataUrl() {
  const response = await fetch("./assets/fuchsjagd/qr-logo.png");
  if (!response.ok) {
    throw new Error(adminStrings.defaultQrLogoUnavailable);
  }
  const imageBlob = await response.blob();
  return readHuntLogoFile(new File([imageBlob], "qr-logo.png", {
    type: imageBlob.type
  }));
}

async function setDefaultQrLogo(targetDraft) {
  targetDraft.qrLogoDataUrl = await getBundledQrLogoDataUrl();
  targetDraft.qrLogoEnabled = true;
}

function getFinish(draftValue) {
  return draftValue.stations.find((station) => station.kind === "finish");
}

function getIntermediate(draftValue) {
  return draftValue.stations.filter((station) => station.kind === "station");
}

function updateStatus() {
  if (!publishedConfig || !draft) {
    return;
  }

  if (draftsDiffer(publishedConfig, draft)) {
    draftStatus.textContent = "Lokaler Entwurf – nicht veröffentlicht";
    draftStatus.className = "status-banner status-draft";
  } else {
    draftStatus.textContent = "Veröffentlichte Konfiguration";
    draftStatus.className = "status-banner status-published";
  }
}

function setSaveStatus(status) {
  saveStatus.textContent = status;
  saveStatus.className = "save-status";
  if (status === adminStrings.unsavedChanges) {
    saveStatus.classList.add("save-status-unsaved");
  } else if (status === adminStrings.saveFailedStatus) {
    saveStatus.classList.add("save-status-error");
  } else {
    saveStatus.classList.add("save-status-saved");
  }
}

function markUnsaved() {
  dirty = true;
  setSaveStatus(adminStrings.unsavedChanges);
  invalidateGeneratedArtifacts();
}

function invalidateGeneratedArtifacts() {
  if (!generatedSnapshot) {
    return;
  }
  generatedSnapshot = null;
  generationActions.hidden = true;
  qrPreviews.replaceChildren();
  generationStatus.textContent =
    "Die zuvor generierte Schnitzeljagd ist veraltet. Bitte erneut generieren.";
  generationStatus.className = "generation-status generation-status-outdated";
}

function getGenerationStoreErrorMessage(error) {
  if (error?.code === "qr-encoding-failed") {
    return adminStrings.qrLogoEncodingFailed;
  }
  if (!(error instanceof AdminGenerationStoreError)) {
    return adminStrings.generationFailed;
  }
  const messages = {
    unavailable: adminStrings.generationUnavailable,
    "open-failed": adminStrings.generationOpenFailed,
    blocked: adminStrings.generationBlocked,
    "read-failed": adminStrings.generationReadFailed,
    "transaction-failed": adminStrings.generationTransactionFailed,
    "quota-exceeded": adminStrings.generationQuotaExceeded,
    corrupt: adminStrings.generationCorrupt,
    "unsupported-version": adminStrings.generationUnsupported
  };
  return messages[error.code] || adminStrings.generationTransactionFailed;
}

function setSavedGenerationState(status, available = false) {
  savedGenerationStatus.textContent = status;
  savedGenerationStatus.className = "save-status";
  savedGenerationStatus.classList.add(
    status === adminStrings.generationSaveFailed ||
      status === adminStrings.generationCorrupt ||
      status === adminStrings.generationUnsupported
      ? "save-status-error"
      : "save-status-saved"
  );
  restoreGeneratedHunt.hidden = !available;
}

async function checkSavedGenerationSnapshot() {
  try {
    storedGenerationSnapshot = await loadGeneratedSnapshot();
    generationStoreReady = true;
    generationRecordExists = Boolean(storedGenerationSnapshot);
    setSavedGenerationState(
      storedGenerationSnapshot
        ? adminStrings.generationAvailable
        : adminStrings.generationNone,
      Boolean(storedGenerationSnapshot)
    );
  } catch (error) {
    storedGenerationSnapshot = null;
    generationRecordExists = error instanceof AdminGenerationStoreError &&
      ["corrupt", "unsupported-version"].includes(error.code);
    generationStoreReady = generationRecordExists;
    generateHuntButton.disabled = !generationStoreReady;
    const message = getGenerationStoreErrorMessage(error);
    setSavedGenerationState(
      generationRecordExists ? message : adminStrings.generationSaveFailed
    );
    showErrors([message]);
  }
}

function confirmGenerationReplacement() {
  return new Promise((resolve) => {
    replaceGenerationDialog.addEventListener("close", () => {
      resolve(replaceGenerationDialog.returnValue === "replace");
    }, { once: true });
    replaceGenerationDialog.showModal();
  });
}

huntNameInput.addEventListener("input", () => {
  if (draft) {
    setHuntName(draft, huntNameInput.value);
  }
  markUnsaved();
});

welcomeTextInput.addEventListener("input", () => {
  if (draft) {
    draft.welcomeText = welcomeTextInput.value;
  }
  updateCharacterCount(welcomeTextInput, welcomeTextCount);
  markUnsaved();
});

qrLogoEnabledInput.addEventListener("change", async () => {
  if (draft) {
    draft.qrLogoEnabled = qrLogoEnabledInput.checked;
  }
  dirty = true;
  setSaveStatus(adminStrings.unsavedChanges);
  await updateLogoPresentation();
});

participantLogoEnabledInput.addEventListener("change", async () => {
  if (draft) {
    draft.participantLogoEnabled = participantLogoEnabledInput.checked;
  }
  dirty = true;
  setSaveStatus(adminStrings.unsavedChanges);
  await updateLogoPresentation();
});

huntLogoInput.addEventListener("change", async () => {
  const [file] = huntLogoInput.files || [];
  if (!file || !draft) {
    return;
  }

  try {
    draft.logoDataUrl = await readHuntLogoFile(file);
    if (participantLogoEnabledInput.disabled) {
      draft.participantLogoEnabled = true;
    }
    updateParticipantLogoControl();
    updateQrLogoControl();
    huntLogoPreview.src = draft.logoDataUrl;
    huntLogoPreviewContainer.hidden = false;
    markUnsaved();
    showErrors([]);
  } catch (error) {
    huntLogoInput.value = "";
    const message = error.message === "unsupported-type"
      ? adminStrings.logoFileType
      : error.message === "too-large"
        ? adminStrings.logoFileTooLarge
        : error.message === "read-failed"
          ? adminStrings.logoFileReadFailed
          : adminStrings.logoFileInvalid;
    showErrors([message]);
  }
});

document.querySelector("#remove-race-logo").addEventListener("click", () => {
  if (!draft) {
    return;
  }
  draft.logoDataUrl = null;
  draft.participantLogoEnabled = false;
  if (!draft.qrLogoDataUrl) {
    draft.qrLogoEnabled = false;
  }
  huntLogoInput.value = "";
  huntLogoPreview.removeAttribute("src");
  huntLogoPreviewContainer.hidden = true;
  updateParticipantLogoControl();
  updateQrLogoControl();
  markUnsaved();
  showErrors([]);
});

qrHuntLogoInput.addEventListener("change", async () => {
  const [file] = qrHuntLogoInput.files || [];
  if (!file || !draft) {
    return;
  }

  try {
    draft.qrLogoDataUrl = await readHuntLogoFile(file);
    updateQrLogoControl();
    dirty = true;
    setSaveStatus(adminStrings.unsavedChanges);
    showErrors([]);
    await updateLogoPresentation();
  } catch (error) {
    qrHuntLogoInput.value = "";
    const message = error.message === "unsupported-type"
      ? adminStrings.logoFileType
      : error.message === "too-large"
        ? adminStrings.logoFileTooLarge
        : error.message === "read-failed"
          ? adminStrings.logoFileReadFailed
          : adminStrings.logoFileInvalid;
    showErrors([message]);
  }
});

document.querySelector("#remove-qr-race-logo").addEventListener("click", async () => {
  if (!draft) {
    return;
  }
  draft.qrLogoDataUrl = null;
  if (!draft.logoDataUrl) {
    draft.qrLogoEnabled = false;
  }
  qrHuntLogoInput.value = "";
  updateQrLogoControl();
  dirty = true;
  setSaveStatus(adminStrings.unsavedChanges);
  showErrors([]);
  await updateLogoPresentation();
});

function updateQrLogoControl() {
  const hasLogo = Boolean(draft?.qrLogoDataUrl || draft?.logoDataUrl);
  qrLogoEnabledInput.disabled = !hasLogo;
  qrLogoEnabledInput.checked = hasLogo && draft.qrLogoEnabled !== false;
  qrHuntLogoInput.value = "";
  qrHuntLogoPreview.alt = adminStrings.qrLogoPreviewAlt;
  if (draft?.qrLogoDataUrl) {
    qrHuntLogoPreview.src = draft.qrLogoDataUrl;
    qrHuntLogoPreviewContainer.hidden = false;
  } else {
    qrHuntLogoPreview.removeAttribute("src");
    qrHuntLogoPreviewContainer.hidden = true;
  }
}

function isDraftDifferentOnlyByLogoPresentation(snapshot, currentDraft) {
  const comparableDraft = deepClone(currentDraft);
  for (const property of [
    "qrLogoDataUrl",
    "qrLogoEnabled",
    "participantLogoEnabled"
  ]) {
    if (Object.hasOwn(snapshot.sourceDraft, property)) {
      comparableDraft[property] = snapshot.sourceDraft[property];
    } else {
      delete comparableDraft[property];
    }
  }
  return createDraftFingerprint(comparableDraft) === snapshot.sourceFingerprint;
}

async function updateLogoPresentation() {
  if (
    generatedSnapshot &&
    isDraftDifferentOnlyByLogoPresentation(generatedSnapshot, draft)
  ) {
    await updateGeneratedLogoPresentation(generatedSnapshot);
  } else {
    markUnsaved();
  }
}

async function updateGeneratedLogoPresentation(snapshot) {
  const sourceDraft = deepClone(snapshot.sourceDraft);
  sourceDraft.qrLogoEnabled = draft.qrLogoEnabled !== false &&
    Boolean(draft.qrLogoDataUrl || draft.logoDataUrl);
  sourceDraft.participantLogoEnabled = draft.participantLogoEnabled !== false &&
    Boolean(draft.logoDataUrl);
  if (Object.hasOwn(draft, "qrLogoDataUrl")) {
    sourceDraft.qrLogoDataUrl = draft.qrLogoDataUrl;
  } else {
    delete sourceDraft.qrLogoDataUrl;
  }
  const config = deepClone(snapshot.config);
  config.participantLogoEnabled = sourceDraft.participantLogoEnabled;
  if (typeof sourceDraft.qrLogoDataUrl === "string" && sourceDraft.qrLogoDataUrl) {
    config.qrLogoDataUrl = sourceDraft.qrLogoDataUrl;
  } else {
    delete config.qrLogoDataUrl;
  }
  const updatedSnapshot = {
    ...snapshot,
    config,
    sourceDraft,
    sourceFingerprint: createDraftFingerprint(sourceDraft)
  };

  try {
    const errorCorrectionLevel = sourceDraft.qrLogoEnabled ? "H" : "M";
    for (const artifact of updatedSnapshot.qrArtifacts) {
      createQrMatrix(artifact.payload, errorCorrectionLevel);
    }
    const stagedPreviews = document.createElement("div");
    await renderQrPreviews(updatedSnapshot, stagedPreviews);
    await saveGeneratedSnapshot(
      updatedSnapshot,
      window.indexedDB,
      window.crypto
    );
    generatedSnapshot = updatedSnapshot;
    storedGenerationSnapshot = updatedSnapshot;
    qrPreviews.replaceChildren(...stagedPreviews.childNodes);
    generationStatus.textContent = adminStrings.generationNotPublished;
    generationStatus.className = "generation-status generation-status-generated";
    setSavedGenerationState(adminStrings.generationSaved, true);
    updateStatus();
  } catch (error) {
    for (const property of [
      "qrLogoDataUrl",
      "qrLogoEnabled",
      "participantLogoEnabled"
    ]) {
      if (Object.hasOwn(snapshot.sourceDraft, property)) {
        draft[property] = snapshot.sourceDraft[property];
      } else {
        delete draft[property];
      }
    }
    updateParticipantLogoControl();
    updateQrLogoControl();
    const message = getGenerationStoreErrorMessage(error);
    generationStatus.textContent = message;
    generationStatus.className = "generation-status generation-status-outdated";
    setSavedGenerationState(adminStrings.generationSaveFailed, true);
    showErrors([message]);
  }
}

function updateConflictWarning() {
  const conflict = document.querySelector("#configuration-conflict");
  if (
    storedDraftRecord &&
    publishedConfigurationChanged(
      publishedConfig,
      storedDraftRecord.publishedBaseline
    )
  ) {
    conflict.hidden = false;
  } else {
    conflict.hidden = true;
  }
}

function updateCharacterCount(input, countElement) {
  countElement.textContent = String(input.value.length);
}

function renderIntermediateStations() {
  intermediateStationsContainer.replaceChildren();

  getIntermediate(draft).forEach((station, index) => {
    const stationElement = document.createElement("article");
    stationElement.className = "station-editor";

    const heading = document.createElement("h3");
    heading.textContent = `Zwischenstation ${index + 1}`;

    const nameField = document.createElement("div");
    nameField.className = "field";
    const nameLabel = document.createElement("label");
    nameLabel.htmlFor = `station-name-${index}`;
    nameLabel.textContent = "Stationsname";
    const nameInput = document.createElement("input");
    nameInput.id = `station-name-${index}`;
    nameInput.type = "text";
    nameInput.required = true;
    nameInput.value = station.name;
    nameInput.dataset.stationId = station.id;
    nameInput.dataset.field = "name";
    nameField.append(nameLabel, nameInput);

    const descriptionField = document.createElement("div");
    descriptionField.className = "field";
    const descriptionLabel = document.createElement("label");
    descriptionLabel.htmlFor = `station-description-${index}`;
    descriptionLabel.textContent = "Beschreibung";
    const descriptionInput = document.createElement("textarea");
    descriptionInput.id = `station-description-${index}`;
    descriptionInput.rows = 3;
    descriptionInput.maxLength = 250;
    descriptionInput.value = station.description || "";
    descriptionInput.dataset.stationId = station.id;
    descriptionInput.dataset.field = "description";

    const count = document.createElement("p");
    count.className = "character-count";
    count.textContent = `${descriptionInput.value.length}/250 Zeichen`;

    descriptionField.append(descriptionLabel, descriptionInput, count);

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "danger-button";
    removeButton.dataset.removeStationId = station.id;
    removeButton.textContent = "Diese Station entfernen";

    stationElement.append(heading, nameField, descriptionField, removeButton);
    intermediateStationsContainer.append(stationElement);
  });
}

function renderDraft() {
  const start = getStart(draft);
  const finish = getFinish(draft);

  huntNameInput.value = draft.name || "";
  welcomeTextInput.value = draft.welcomeText || "";
  updateParticipantLogoControl();
  updateQrLogoControl();
  huntLogoInput.value = "";
  huntLogoPreview.alt = adminStrings.logoPreviewAlt;
  if (draft.logoDataUrl) {
    huntLogoPreview.src = draft.logoDataUrl;
    huntLogoPreviewContainer.hidden = false;
  } else {
    huntLogoPreview.removeAttribute("src");
    huntLogoPreviewContainer.hidden = true;
  }
  stationCountInput.value = String(getIntermediate(draft).length);
  maxDurationInput.value = draft.maxDurationMinutes === null
    ? ""
    : String(draft.maxDurationMinutes);
  startNameInput.value = start.name;
  startDescriptionInput.value = start.description || "";
  finishNameInput.value = finish.name;
  finishDescriptionInput.value = finish.description || "";

  updateCharacterCount(startDescriptionInput, document.querySelector("#start-description-count"));
  updateCharacterCount(finishDescriptionInput, document.querySelector("#finish-description-count"));
  updateCharacterCount(welcomeTextInput, welcomeTextCount);
  renderIntermediateStations();
  updateStatus();
}

function readDraftFromForm() {
  setHuntName(draft, huntNameInput.value);
  draft.welcomeText = welcomeTextInput.value;
  draft.participantLogoEnabled = participantLogoEnabledInput.checked;
  draft.qrLogoEnabled = qrLogoEnabledInput.checked;
  getStart(draft).name = startNameInput.value;
  getStart(draft).description = startDescriptionInput.value;
  getFinish(draft).name = finishNameInput.value;
  getFinish(draft).description = finishDescriptionInput.value;

  const durationValue = maxDurationInput.value.trim();
  draft.maxDurationMinutes = durationValue === "" ? null : Number(durationValue);

  for (const input of intermediateStationsContainer.querySelectorAll("[data-station-id]")) {
    const station = getIntermediate(draft).find((item) => item.id === input.dataset.stationId);
    if (station) {
      station[input.dataset.field] = input.value;
    }
  }
}

function showErrors(errors) {
  errorSummary.replaceChildren();
  if (errors.length === 0) {
    errorSummary.hidden = true;
    return;
  }

  const heading = document.createElement("p");
  heading.textContent = "Bitte korrigieren Sie folgende Angaben:";
  const list = document.createElement("ul");
  for (const error of errors) {
    const item = document.createElement("li");
    item.textContent = error;
    list.append(item);
  }
  errorSummary.append(heading, list);
  errorSummary.hidden = false;
  errorSummary.scrollIntoView({ block: "nearest" });
}

function validateDraft() {
  readDraftFromForm();
  const errors = validateAdministrationDraft(draft);
  showErrors(errors);
  updateStatus();
  return errors.length === 0;
}

function persistDraft(showConfirmation = false) {
  readDraftFromForm();
  if (!validateDraft()) {
    setSaveStatus(adminStrings.saveFailedStatus);
    return false;
  }

  try {
    const record = saveDraft(window.localStorage, draft, publishedConfig);
    storedDraftRecord = record;
    dirty = false;
    updateConflictWarning();
    if (showConfirmation) {
      setSaveStatus(adminStrings.draftSaved);
    } else {
      updateStatus();
    }
    return true;
  } catch {
    showErrors([adminStrings.saveFailed]);
    setSaveStatus(adminStrings.saveFailedStatus);
    return false;
  }
}

async function initialize() {
  try {
    publishedConfig = await loadPublishedConfiguration();
    const publishedValidation = validateHuntConfig(publishedConfig);
    if (!publishedValidation.valid) {
      throw new Error(publishedValidation.errors.join(" "));
    }

    publishedHuntId.textContent = publishedConfig.raceId;
    publishedHuntName.textContent = publishedConfig.name;

    let storedRecord;
    try {
      storedRecord = loadDraftRecord(window.localStorage);
    } catch (storageError) {
      if (storageError instanceof DraftStorageError) {
        storedRecord = null;
        draft = createDraftFromPublished(publishedConfig);
        renderDraft();
        draftStatus.textContent = adminStrings.loadingFailed;
        draftStatus.className = "status-banner status-error";
        setSaveStatus(adminStrings.saveFailedStatus);
        showErrors([adminStrings.corruptDraft]);
        return;
      }
      throw new Error(adminStrings.storageUnavailable);
    }

    storedDraftRecord = storedRecord;
    draft = storedRecord?.draft
      ? storedRecord.draft
      : createDraftFromPublished(publishedConfig);
    const hasSavedQrLogoSetting = storedRecord
      ? Object.hasOwn(storedRecord.draft, "qrLogoDataUrl")
      : Object.hasOwn(publishedConfig, "qrLogoDataUrl");
    if (!hasSavedQrLogoSetting) {
      await setDefaultQrLogo(draft);
    }
    renderDraft();
    draftStatus.textContent = storedRecord
      ? adminStrings.draftLoaded
      : adminStrings.publishedLoaded;
    setSaveStatus(storedRecord && hasSavedQrLogoSetting
      ? adminStrings.draftSaved
      : adminStrings.unsavedChanges
    );
    updateConflictWarning();
    await checkSavedGenerationSnapshot();
  } catch (error) {
    console.error(error);
    draftStatus.textContent = adminStrings.loadingFailed;
    draftStatus.className = "status-banner status-error";
    form.querySelectorAll("input, textarea, button").forEach((control) => {
      control.disabled = true;
    });
  }
}

stationCountInput.addEventListener("change", () => {
  if (!draft) {
    return;
  }
  readDraftFromForm();
  const count = stationCountInput.value === "" ? 0 : Number(stationCountInput.value);
  if (!Number.isInteger(count) || count < 0) {
    showErrors(["Die Anzahl Zwischenstationen muss eine nicht-negative ganze Zahl sein."]);
    return;
  }
  setIntermediateStationCount(draft, count);
  renderDraft();
  markUnsaved();
});

document.querySelector("#add-station").addEventListener("click", () => {
  if (!draft) {
    return;
  }
  readDraftFromForm();
  setIntermediateStationCount(draft, getIntermediate(draft).length + 1);
  renderDraft();
  markUnsaved();
});

intermediateStationsContainer.addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove-station-id]");
  if (!button) {
    return;
  }
  readDraftFromForm();
  removeIntermediateStation(draft, button.dataset.removeStationId);
  renderDraft();
  markUnsaved();
});

intermediateStationsContainer.addEventListener("input", (event) => {
  if (event.target.matches("textarea")) {
    const count = event.target.nextElementSibling;
    if (count?.classList.contains("character-count")) {
      count.textContent = `${event.target.value.length}/250 Zeichen`;
    }
  }
  markUnsaved();
});

[startNameInput, startDescriptionInput, finishNameInput, finishDescriptionInput, maxDurationInput]
  .forEach((input) => {
    input.addEventListener("input", () => {
      if (input === startDescriptionInput) {
        updateCharacterCount(input, document.querySelector("#start-description-count"));
      }
      if (input === finishDescriptionInput) {
        updateCharacterCount(input, document.querySelector("#finish-description-count"));
      }
      markUnsaved();
    });
  });

document.querySelector("#save-draft").addEventListener("click", () => {
  persistDraft(true);
});

document.querySelector("#load-draft").addEventListener("click", async () => {
  if (dirty && !window.confirm("Ungespeicherte Änderungen verwerfen und den lokal gespeicherten Entwurf laden?")) {
    return;
  }

  let record;
  try {
    record = loadDraftRecord(window.localStorage);
  } catch (storageError) {
    setSaveStatus(adminStrings.saveFailedStatus);
    showErrors([
      storageError instanceof DraftStorageError
        ? adminStrings.corruptDraft
        : adminStrings.storageUnavailable
    ]);
    return;
  }
  if (!record) {
    setSaveStatus(adminStrings.saveFailedStatus);
    showErrors([adminStrings.missingDraft]);
    return;
  }

  storedDraftRecord = record;
  draft = deepClone(record.draft);
  if (!Object.hasOwn(record.draft, "qrLogoDataUrl")) {
    try {
      await setDefaultQrLogo(draft);
    } catch {
      showErrors([adminStrings.defaultQrLogoUnavailable]);
      return;
    }
  }
  invalidateGeneratedArtifacts();
  dirty = false;
  renderDraft();
  setSaveStatus(adminStrings.draftSaved);
  draftStatus.textContent = adminStrings.draftLoaded;
  updateConflictWarning();
  showErrors([]);
});

document.querySelector("#discard-draft").addEventListener("click", async () => {
  if (!publishedConfig) {
    return;
  }
  if (!window.confirm(adminStrings.discardConfirmation)) {
    return;
  }
  draft = resetToPublished(window.localStorage, publishedConfig);
  if (!Object.hasOwn(publishedConfig, "qrLogoDataUrl")) {
    try {
      await setDefaultQrLogo(draft);
    } catch {
      showErrors([adminStrings.defaultQrLogoUnavailable]);
      return;
    }
  }
  invalidateGeneratedArtifacts();
  storedDraftRecord = null;
  dirty = false;
  renderDraft();
  draftStatus.textContent = adminStrings.draftDiscarded;
  draftStatus.className = "status-banner status-published";
  setSaveStatus(adminStrings.unsavedChanges);
  showErrors([]);
});

document.querySelector("#continue-draft").addEventListener("click", () => {
  document.querySelector("#configuration-conflict").hidden = true;
  draftStatus.textContent = "Bestehender Entwurf wird weiter bearbeitet.";
  draftStatus.className = "status-banner status-draft";
});

document.querySelector("#load-published").addEventListener("click", async () => {
  if (dirty && !window.confirm("Ungespeicherte Änderungen verwerfen und die neu veröffentlichte Konfiguration laden?")) {
    return;
  }

  draft = resetToPublished(window.localStorage, publishedConfig);
  if (!Object.hasOwn(publishedConfig, "qrLogoDataUrl")) {
    try {
      await setDefaultQrLogo(draft);
    } catch {
      showErrors([adminStrings.defaultQrLogoUnavailable]);
      return;
    }
  }
  invalidateGeneratedArtifacts();
  storedDraftRecord = null;
  dirty = false;
  document.querySelector("#configuration-conflict").hidden = true;
  renderDraft();
  draftStatus.textContent = adminStrings.publishedLoaded;
  draftStatus.className = "status-banner status-published";
  setSaveStatus(adminStrings.unsavedChanges);
  showErrors([]);
});

document.querySelector("#cancel-generation-replacement").addEventListener("click", () => {
  replaceGenerationDialog.close("cancel");
});

document.querySelector("#confirm-generation-replacement").addEventListener("click", () => {
  replaceGenerationDialog.close("replace");
});

restoreGeneratedHunt.addEventListener("click", async () => {
  if (
    dirty &&
    !window.confirm(adminStrings.generationRestoreConfirmation)
  ) {
    return;
  }

  try {
    const snapshot = await loadGeneratedSnapshot();
    if (!snapshot) {
      generationStoreReady = true;
      generationRecordExists = false;
      storedGenerationSnapshot = null;
      setSavedGenerationState(adminStrings.generationMissing);
      showErrors([adminStrings.generationMissing]);
      return;
    }

    await validateGeneratedSnapshot(snapshot, window.crypto);
    storedGenerationSnapshot = snapshot;
    generationStoreReady = true;
    generationRecordExists = true;
    generatedSnapshot = snapshot;
    draft = deepClone(snapshot.sourceDraft);
    dirty = true;
    renderDraft();
    setSaveStatus(adminStrings.unsavedChanges);
    draftStatus.textContent = adminStrings.generationRestored;
    draftStatus.className = "status-banner status-draft";
    setSavedGenerationState(adminStrings.generationAvailable, true);
    generationStatus.textContent = adminStrings.generationNotPublished;
    generationStatus.className = "generation-status generation-status-generated";
    generationActions.hidden = false;
    await renderQrPreviews(snapshot);
    showErrors([]);
  } catch (error) {
    generatedSnapshot = null;
    generationStoreReady = error instanceof AdminGenerationStoreError &&
      ["corrupt", "unsupported-version"].includes(error.code);
    generateHuntButton.disabled = !generationStoreReady;
    generationActions.hidden = true;
    qrPreviews.replaceChildren();
    const message = getGenerationStoreErrorMessage(error);
    setSavedGenerationState(message);
    showErrors([message]);
  }
});

async function renderQrPreviews(snapshot, container = qrPreviews) {
  container.replaceChildren();

  for (const artifact of snapshot.qrArtifacts) {
    const card = document.createElement("article");
    card.className = "qr-preview-card";

    const stationLabel =
      artifact.station.kind === "start"
        ? "START"
        : artifact.station.kind === "finish"
          ? "FINISH"
          : `Station ${artifact.station.number}`;

    const heading = document.createElement("h3");
    heading.textContent = `${stationLabel} – ${artifact.station.name}`;

    const canvas = document.createElement("canvas");
    canvas.setAttribute("role", "img");
    canvas.setAttribute(
      "aria-label",
      `QR-Code für ${stationLabel}: ${artifact.station.name}`
    );
    await renderQrToCanvas(artifact.payload, canvas, 256, {
      logoDataUrl: getQrLogoDataUrl(snapshot.sourceDraft),
      includeLogo: snapshot.sourceDraft.qrLogoEnabled === true
    });

    card.append(heading, canvas);
    container.append(card);
  }
}

generateHuntButton.addEventListener("click", async () => {
  if (!generationStoreReady) {
    showErrors([adminStrings.generationReadFailed]);
    return;
  }

  if (
    generationRecordExists &&
    !await confirmGenerationReplacement()
  ) {
    return;
  }

  readDraftFromForm();
  const errors = validateAdministrationDraft(draft);
  showErrors(errors);
  if (errors.length > 0) {
    generationStatus.textContent = adminStrings.generationInvalid;
    generationStatus.className = "generation-status generation-status-outdated";
    return;
  }

  generateHuntButton.disabled = true;
  generationStatus.textContent = adminStrings.generationInProgress;
  generationStatus.className = "generation-status";

  try {
    const baseUrl = getApplicationBaseUrl(window.location);
    const snapshot = await generateHuntSnapshot({
      draft,
      applicationUrl: baseUrl,
      cryptoApi: window.crypto
    });
    const errorCorrectionLevel = draft.qrLogoEnabled ? "H" : "M";
    for (const artifact of snapshot.qrArtifacts) {
      createQrMatrix(artifact.payload, errorCorrectionLevel);
    }
    const validation = validateHuntConfig(snapshot.config);
    if (!validation.valid) {
      throw new Error(validation.errors.join(" "));
    }

    await saveGeneratedSnapshot(snapshot, window.indexedDB, window.crypto);

    storedGenerationSnapshot = snapshot;
    generationRecordExists = true;
    generatedSnapshot = snapshot;
    setSavedGenerationState(adminStrings.generationSaved, true);
    generationStatus.textContent = adminStrings.generationNotPublished;
    generationStatus.className = "generation-status generation-status-generated";
    generationActions.hidden = false;
    await renderQrPreviews(snapshot);
    showErrors([]);
  } catch (error) {
    const message = getGenerationStoreErrorMessage(error);
    generationStatus.textContent = message;
    generationStatus.className = "generation-status generation-status-outdated";
    setSavedGenerationState(
      adminStrings.generationSaveFailed,
      Boolean(storedGenerationSnapshot)
    );
    showErrors([message]);
  } finally {
    generateHuntButton.disabled = false;
  }
});

document.querySelector("#download-config").addEventListener("click", () => {
  if (
    !generatedSnapshot ||
    isSnapshotOutdated(generatedSnapshot, draft)
  ) {
    generationStatus.textContent =
      "Die generierten Dateien sind veraltet. Bitte erneut generieren.";
    return;
  }

  try {
    downloadTextFile({
      text: createHuntConfigJson(generatedSnapshot.config),
      fileName: "race.config.json",
      mimeType: "application/json"
    });
  } catch {
    generationStatus.textContent =
      "Die Konfiguration konnte nicht heruntergeladen werden.";
  }
});

document.querySelector("#download-pdf").addEventListener("click", async () => {
  if (
    !generatedSnapshot ||
    isSnapshotOutdated(generatedSnapshot, draft)
  ) {
    generationStatus.textContent =
      "Die generierten Dateien sind veraltet. Bitte erneut generieren.";
    return;
  }

  try {
    await downloadQrPdf(generatedSnapshot);
  } catch {
    generationStatus.textContent =
      "Das PDF konnte nicht erstellt oder heruntergeladen werden.";
  }
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
});

updateMessage.textContent = strings.updateAvailable;
registerServiceWorkerUpdates({
  noticeElement: updateNotice,
  messageElement: updateMessage,
  updateButton: updateApplication,
  onError: (message) => {
    draftStatus.textContent = message;
    draftStatus.className = "status-banner status-error";
  }
});

initialize();
