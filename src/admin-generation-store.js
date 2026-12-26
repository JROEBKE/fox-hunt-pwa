import {
  createDraftFingerprint,
  validateAdministrationDraft
} from "./admin-config.js";
import { sha256Hex } from "./crypto-identifiers.js";
import { parseQrPayloadUrl } from "./qr-payload.js";
import { validateRaceConfig } from "./race-config.js";
import { GENERATED_SNAPSHOT_VERSION } from "./race-generation.js";
import { createQrMatrix } from "./qr-renderer.js";

export const ADMIN_GENERATION_DATABASE = "schnitzeljagd-admin";
export const ADMIN_GENERATION_DATABASE_VERSION = 1;
export const ADMIN_GENERATION_STORE = "generated-races";
export const ADMIN_GENERATION_KEY = "latest";

export class AdminGenerationStoreError extends Error {
  constructor(code) {
    super(code);
    this.name = "AdminGenerationStoreError";
    this.code = code;
  }
}

function assertSnapshot(condition, code = "corrupt") {
  if (!condition) {
    throw new AdminGenerationStoreError(code);
  }
}

export async function validateGeneratedSnapshot(
  snapshot,
  cryptoApi = globalThis.crypto
) {
  assertSnapshot(snapshot && typeof snapshot === "object");
  assertSnapshot(
    snapshot.snapshotVersion === GENERATED_SNAPSHOT_VERSION,
    "unsupported-version"
  );
  assertSnapshot(
    Object.keys(snapshot).sort().join(",") ===
      "config,generatedAt,qrArtifacts,secrets,snapshotVersion,sourceDraft,sourceFingerprint"
  );
  assertSnapshot(
    typeof snapshot.generatedAt === "string" &&
      Number.isFinite(Date.parse(snapshot.generatedAt))
  );
  assertSnapshot(
    Array.isArray(snapshot.qrArtifacts) &&
      Array.isArray(snapshot.secrets) &&
      snapshot.qrArtifacts.length > 0 &&
      snapshot.qrArtifacts.length === snapshot.secrets.length
  );
  assertSnapshot(
    Array.isArray(snapshot.sourceDraft?.stations) &&
      validateAdministrationDraft(snapshot.sourceDraft).length === 0 &&
      snapshot.sourceFingerprint === createDraftFingerprint(snapshot.sourceDraft)
  );
  assertSnapshot(
    Object.keys(snapshot.sourceDraft).every((key) =>
      [
        "schemaVersion",
        "raceId",
        "name",
        "isSample",
        "maxDurationMinutes",
        "welcomeText",
        "logoDataUrl",
        "participantLogoEnabled",
        "qrLogoDataUrl",
        "illustrationUrl",
        "qrLogoEnabled",
        "stations"
      ].includes(key)
    ) &&
      snapshot.sourceDraft.stations.every((station) =>
        Object.keys(station).every((key) =>
          ["id", "kind", "number", "name", "description", "secretCommitment"].includes(key)
        )
      )
  );

  const configValidation = validateRaceConfig(snapshot.config);
  assertSnapshot(configValidation.valid && snapshot.config.isSample === false);
  assertSnapshot(/^r_[A-Za-z0-9_-]{22,}$/.test(snapshot.config.raceId));

  const stations = snapshot.config.stations;
  const sourceStations = snapshot.sourceDraft.stations;
  const sourceIntermediateCount = sourceStations.filter(
    (station) => station.kind === "station"
  ).length;
  const expectedConfigOrder = [
    sourceStations.find((station) => station.kind === "start"),
    ...sourceStations.filter((station) => station.kind === "station"),
    sourceStations.find((station) => station.kind === "finish")
  ];
  assertSnapshot(
    snapshot.config.name === snapshot.sourceDraft.name.trim() &&
      snapshot.config.maxDurationMinutes === snapshot.sourceDraft.maxDurationMinutes &&
      (snapshot.config.welcomeText || "") ===
        (snapshot.sourceDraft.welcomeText?.trim() || "") &&
      (snapshot.config.logoDataUrl || null) ===
        (snapshot.sourceDraft.logoDataUrl || null) &&
      (
        (!Object.hasOwn(snapshot.config, "participantLogoEnabled") &&
          !Object.hasOwn(snapshot.sourceDraft, "participantLogoEnabled")) ||
        snapshot.config.participantLogoEnabled ===
          (snapshot.sourceDraft.participantLogoEnabled !== false)
      ) &&
      (snapshot.config.qrLogoDataUrl || null) ===
        (snapshot.sourceDraft.qrLogoDataUrl || null) &&
      (
        !Object.hasOwn(snapshot.config, "illustrationUrl") ||
        snapshot.config.illustrationUrl ===
          snapshot.sourceDraft.illustrationUrl
      ) &&
      expectedConfigOrder.length === stations.length &&
      sourceIntermediateCount + 2 === stations.length &&
      expectedConfigOrder.every((sourceStation, index) =>
        sourceStation &&
        stations[index].kind === sourceStation.kind &&
        stations[index].number === index &&
        stations[index].name === sourceStation.name.trim() &&
        stations[index].description === sourceStation.description
      )
  );
  assertSnapshot(stations.length === snapshot.qrArtifacts.length);
  assertSnapshot(
    new Set(stations.map((station) => station.id)).size === stations.length
  );
  assertSnapshot(
    new Set(snapshot.secrets.map((entry) => entry.stationIdentifier)).size ===
      snapshot.secrets.length
  );
  assertSnapshot(
    new Set(snapshot.secrets.map((entry) => entry.stationSecret)).size ===
      snapshot.secrets.length
  );

  for (let index = 0; index < stations.length; index += 1) {
    const station = stations[index];
    const artifact = snapshot.qrArtifacts[index];
    const secret = snapshot.secrets[index];
    const stationPrefix = `${station.kind}_`;
    assertSnapshot(
      artifact &&
        JSON.stringify(artifact.station) === JSON.stringify(station) &&
        typeof artifact.payload === "string" &&
        typeof artifact.stationSecret === "string" &&
        /^[A-Za-z0-9_-]{22,}$/.test(artifact.stationSecret) &&
        station.id.startsWith(stationPrefix) &&
        /^[A-Za-z0-9_-]{22,}$/.test(station.id.slice(stationPrefix.length)) &&
        secret?.stationIdentifier === station.id &&
        secret.stationSecret === artifact.stationSecret
    );
    assertSnapshot(await sha256Hex(artifact.stationSecret, cryptoApi) === station.secretCommitment);

    const parsedPayload = parseQrPayloadUrl(artifact.payload);
    assertSnapshot(
      parsedPayload &&
        parsedPayload.raceId === snapshot.config.raceId &&
        parsedPayload.stationIdentifier === station.id &&
        parsedPayload.secret === artifact.stationSecret
    );
    try {
      createQrMatrix(artifact.payload, snapshot.sourceDraft.qrLogoEnabled ? "H" : "M");
    } catch {
      throw new AdminGenerationStoreError("corrupt");
    }
  }

  return true;
}

function openDatabase(indexedDBApi = globalThis.indexedDB) {
  if (!indexedDBApi) {
    return Promise.reject(new AdminGenerationStoreError("unavailable"));
  }

  return new Promise((resolve, reject) => {
    const request = indexedDBApi.open(
      ADMIN_GENERATION_DATABASE,
      ADMIN_GENERATION_DATABASE_VERSION
    );
    let settled = false;
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(ADMIN_GENERATION_STORE)) {
        database.createObjectStore(ADMIN_GENERATION_STORE);
      }
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      if (settled) {
        request.result.close();
        return;
      }
      settled = true;
      resolve(request.result);
    };
    request.onerror = () => {
      if (settled) {
        return;
      }
      settled = true;
      reject(new AdminGenerationStoreError("open-failed"));
    };
    request.onblocked = () => {
      if (settled) {
        return;
      }
      settled = true;
      reject(new AdminGenerationStoreError("blocked"));
    };
  });
}

function runTransaction(database, mode, perform, operation = "write") {
  return new Promise((resolve, reject) => {
    let transaction;
    let result;
    let settled = false;
    const finish = (error) => {
      if (settled) {
        return;
      }
      settled = true;
      database.close();
      if (error) {
        const code = error.name === "QuotaExceededError"
          ? "quota-exceeded"
          : operation === "read"
            ? "read-failed"
            : "transaction-failed";
        reject(new AdminGenerationStoreError(code));
      } else {
        resolve(result);
      }
    };

    try {
      transaction = database.transaction(ADMIN_GENERATION_STORE, mode);
      transaction.oncomplete = () => finish();
      transaction.onerror = () => finish(transaction.error || new Error());
      transaction.onabort = () => finish(transaction.error || new Error());
      perform(transaction.objectStore(ADMIN_GENERATION_STORE), (value) => {
        result = value;
      }, finish);
    } catch {
      finish(new Error());
    }
  });
}

async function readSnapshot(indexedDBApi) {
  const database = await openDatabase(indexedDBApi);
  return runTransaction(database, "readonly", (store, setResult, fail) => {
    const request = store.get(ADMIN_GENERATION_KEY);
    request.onsuccess = () => setResult(request.result ?? null);
    request.onerror = () => fail(request.error || new Error());
  }, "read");
}

export async function loadGeneratedSnapshot(
  indexedDBApi = globalThis.indexedDB,
  cryptoApi = globalThis.crypto
) {
  const snapshot = await readSnapshot(indexedDBApi);
  if (snapshot === null) {
    return null;
  }

  await validateGeneratedSnapshot(snapshot, cryptoApi);
  return snapshot;
}

export async function saveGeneratedSnapshot(
  snapshot,
  indexedDBApi = globalThis.indexedDB,
  cryptoApi = globalThis.crypto
) {
  await validateGeneratedSnapshot(snapshot, cryptoApi);
  const database = await openDatabase(indexedDBApi);
  return runTransaction(database, "readwrite", (store) => {
    store.put(snapshot, ADMIN_GENERATION_KEY);
  });
}

export async function hasGeneratedSnapshot(indexedDBApi = globalThis.indexedDB) {
  const snapshot = await readSnapshot(indexedDBApi);
  return snapshot !== null;
}
