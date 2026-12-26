import {
  generateRandomToken,
  sha256Hex
} from "./crypto-identifiers.js";
import { createQrPayloadUrl } from "./qr-payload.js";
import { createDraftFingerprint, deepClone } from "./admin-config.js";

export const GENERATED_SNAPSHOT_VERSION = 1;

function deepFreeze(value) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) {
    return value;
  }
  Object.freeze(value);
  for (const nestedValue of Object.values(value)) {
    deepFreeze(nestedValue);
  }
  return value;
}

export async function generateHuntSnapshot({
  draft,
  applicationUrl,
  cryptoApi = globalThis.crypto
}) {
  if (!draft || !Array.isArray(draft.stations)) {
    throw new TypeError("Der Entwurf ist ungültig.");
  }

  const sourceDraft = deepClone(draft);
  if (
    !Object.hasOwn(sourceDraft, "participantLogoEnabled") &&
    sourceDraft.logoDataUrl
  ) {
    sourceDraft.participantLogoEnabled = true;
  }
  if (
    !Object.hasOwn(sourceDraft, "qrLogoEnabled") &&
    (sourceDraft.qrLogoDataUrl || sourceDraft.logoDataUrl)
  ) {
    sourceDraft.qrLogoEnabled = true;
  }

  const huntId = `r_${generateRandomToken(16, cryptoApi)}`;
  const startDraft = sourceDraft.stations.find((station) => station.kind === "start");
  const finishDraft = sourceDraft.stations.find((station) => station.kind === "finish");
  const intermediateDraft = sourceDraft.stations.filter((station) =>
    station.kind === "station"
  );

  if (!startDraft || !finishDraft) {
    throw new Error("Start und Ziel sind erforderlich.");
  }

  const stationDrafts = [startDraft, ...intermediateDraft, finishDraft];
  const stations = [];
  const secrets = [];
  const qrArtifacts = [];

  for (let index = 0; index < stationDrafts.length; index += 1) {
    const stationDraft = stationDrafts[index];
    const kind = stationDraft.kind;
    const stationSecret = generateRandomToken(16, cryptoApi);
    const stationPrefix = kind === "start"
      ? "start"
      : kind === "finish"
        ? "finish"
        : "station";
    const stationIdentifier = `${stationPrefix}_${generateRandomToken(16, cryptoApi)}`;
    const secretCommitment = await sha256Hex(stationSecret, cryptoApi);
    const number = kind === "start"
      ? 0
      : kind === "finish"
        ? intermediateDraft.length + 1
        : index;

    const station = {
      id: stationIdentifier,
      kind,
      number,
      name: stationDraft.name.trim(),
      description: stationDraft.description || "",
      secretCommitment
    };

    stations.push(station);
    secrets.push({
      stationIdentifier,
      stationSecret
    });
    qrArtifacts.push({
      station,
      stationSecret,
      payload: createQrPayloadUrl({
        applicationUrl,
        raceId: huntId,
        stationIdentifier,
        stationSecret
      })
    });
  }

  const config = {
    schemaVersion: "1.0",
    raceId: huntId,
    name: sourceDraft.name.trim(),
    isSample: false,
    maxDurationMinutes: sourceDraft.maxDurationMinutes,
    stations
  };
  if (typeof sourceDraft.welcomeText === "string" && sourceDraft.welcomeText.trim()) {
    config.welcomeText = sourceDraft.welcomeText.trim();
  }
  if (typeof sourceDraft.logoDataUrl === "string" && sourceDraft.logoDataUrl) {
    config.logoDataUrl = sourceDraft.logoDataUrl;
  }
  if (Object.hasOwn(sourceDraft, "participantLogoEnabled")) {
    config.participantLogoEnabled = sourceDraft.participantLogoEnabled;
  }
  if (typeof sourceDraft.qrLogoDataUrl === "string" && sourceDraft.qrLogoDataUrl) {
    config.qrLogoDataUrl = sourceDraft.qrLogoDataUrl;
  }
  const snapshot = {
    snapshotVersion: GENERATED_SNAPSHOT_VERSION,
    config,
    qrArtifacts,
    secrets,
    sourceDraft,
    sourceFingerprint: createDraftFingerprint(sourceDraft),
    generatedAt: new Date().toISOString()
  };

  return deepFreeze(snapshot);
}

export function isSnapshotOutdated(snapshot, draft) {
  if (!snapshot) {
    return false;
  }
  return snapshot.sourceFingerprint !== createDraftFingerprint(draft);
}
