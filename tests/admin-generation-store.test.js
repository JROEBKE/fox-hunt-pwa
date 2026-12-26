import test from "node:test";
import assert from "node:assert/strict";

import {
  ADMIN_GENERATION_DATABASE,
  ADMIN_GENERATION_KEY,
  ADMIN_GENERATION_STORE,
  AdminGenerationStoreError,
  loadGeneratedSnapshot,
  saveGeneratedSnapshot,
  validateGeneratedSnapshot
} from "../src/admin-generation-store.js";
import { createHuntConfigJson } from "../src/config-download.js";
import { createQrPdf } from "../src/pdf-export.js";
import { createQrPayloadUrl } from "../src/qr-payload.js";
import { generateHuntSnapshot } from "../src/race-generation.js";
import { createDraftFingerprint } from "../src/admin-config.js";

function createDraft() {
  return {
    name: "Persistente Testjagd",
    maxDurationMinutes: 45,
    stations: [
      { id: "draft-start", kind: "start", name: "Start", description: "" },
      { id: "draft-station-1", kind: "station", name: "Station 1", description: "Erste Station" },
      { id: "draft-station-2", kind: "station", name: "Museum", description: "Zweite Station" },
      { id: "draft-finish", kind: "finish", name: "Ziel", description: "" }
    ]
  };
}

function createFakeIndexedDb() {
  const databases = new Map();
  let writeError = null;
  let openError = false;
  let blocked = false;
  let readError = false;

  function finishTransaction(transaction, database, mode, objectStoreName, pending) {
    queueMicrotask(() => {
      if (transaction.error) {
        transaction.onabort?.();
        database.close();
        return;
      }
      if (mode === "readwrite") {
        const values = databases.get(database.name).get(objectStoreName);
        for (const [key, value] of pending) {
          values.set(key, structuredClone(value));
        }
      }
      transaction.oncomplete?.();
      database.close();
    });
  }

  const api = {
    open(name) {
      const request = {};
      queueMicrotask(() => {
        if (blocked) {
          request.onblocked?.();
          return;
        }
        if (openError) {
          request.error = new Error("open failure");
          request.onerror?.();
          return;
        }
        let stores = databases.get(name);
        if (!stores) {
          stores = new Map();
          databases.set(name, stores);
          request.result = createDatabase(name, stores);
          request.onupgradeneeded?.();
        } else {
          request.result = createDatabase(name, stores);
        }
        request.onsuccess?.();
      });
      return request;
    }
  };

  function createDatabase(name, stores) {
    return {
      name,
      objectStoreNames: {
        contains: (storeName) => stores.has(storeName)
      },
      createObjectStore(storeName) {
        stores.set(storeName, new Map());
      },
      close() {},
      transaction(storeName, mode) {
        const transaction = {};
        const pending = new Map();
        const values = stores.get(storeName);
        transaction.objectStore = () => ({
          get(key) {
            const request = {};
            queueMicrotask(() => {
              if (readError) {
                transaction.error = new Error("read failure");
                request.onerror?.();
                return finishTransaction(
                  transaction,
                  { name, close() {} },
                  mode,
                  storeName,
                  pending
                );
              }
              request.result = values.get(key) ?? null;
              request.onsuccess?.();
              finishTransaction(
                transaction,
                { name, close() {} },
                mode,
                storeName,
                pending
              );
            });
            return request;
          },
          put(value, key) {
            if (writeError) {
              transaction.error = writeError;
            } else {
              pending.set(key, value);
            }
            finishTransaction(
              transaction,
              { name, close() {} },
              mode,
              storeName,
              pending
            );
          }
        });
        return transaction;
      }
    };
  }

  return {
    api,
    putRaw(snapshot) {
      if (!databases.has(ADMIN_GENERATION_DATABASE)) {
        const stores = new Map([[ADMIN_GENERATION_STORE, new Map()]]);
        databases.set(ADMIN_GENERATION_DATABASE, stores);
      }
      databases.get(ADMIN_GENERATION_DATABASE)
        .get(ADMIN_GENERATION_STORE)
        .set(ADMIN_GENERATION_KEY, structuredClone(snapshot));
    },
    getRaw() {
      return databases.get(ADMIN_GENERATION_DATABASE)
        ?.get(ADMIN_GENERATION_STORE)
        ?.get(ADMIN_GENERATION_KEY) ?? null;
    },
    setWriteError(error) {
      writeError = error;
    },
    setOpenError(value) {
      openError = value;
    },
    setBlocked(value) {
      blocked = value;
    },
    setReadError(value) {
      readError = value;
    },
    databaseNames() {
      return [...databases.keys()];
    }
  };
}

async function generateSnapshot(draft = createDraft()) {
  return generateHuntSnapshot({
    draft,
    applicationUrl: "https://example.org/hunt/"
  });
}

test("generation snapshot survives reload and restores exact secrets, QR payloads, JSON, and PDF", async () => {
  const idb = createFakeIndexedDb();
  const generated = await generateSnapshot();

  await saveGeneratedSnapshot(generated, idb.api);
  const restored = await loadGeneratedSnapshot(idb.api);

  assert.deepEqual(restored, generated);
  assert.deepEqual(
    restored.secrets.map(({ stationIdentifier, stationSecret }) => ({
      stationIdentifier,
      stationSecret
    })),
    generated.secrets
  );
  assert.deepEqual(
    restored.qrArtifacts.map(({ payload }) => payload),
    generated.qrArtifacts.map(({ payload }) => payload)
  );
  assert.equal(createHuntConfigJson(restored.config), createHuntConfigJson(generated.config));
  assert.equal(
    await (await createQrPdf(restored)).text(),
    await (await createQrPdf(generated)).text()
  );
});

test("QR-logo option persists in generations while legacy snapshots remain valid", async () => {
  const draft = createDraft();
  draft.logoDataUrl = "data:image/png;base64,iVBORw0KGgo=";
  draft.qrLogoDataUrl = "data:image/png;base64,iVBORw0KGgo=";
  draft.qrLogoEnabled = true;
  const generated = await generateSnapshot(draft);
  const idb = createFakeIndexedDb();
  await saveGeneratedSnapshot(generated, idb.api);
  const restored = await loadGeneratedSnapshot(idb.api);

  assert.equal(restored.sourceDraft.qrLogoEnabled, true);
  assert.equal(restored.config.qrLogoDataUrl, draft.qrLogoDataUrl);
  assert.equal(Object.hasOwn(restored.config, "qrLogoEnabled"), false);
  assert.deepEqual(restored.qrArtifacts, generated.qrArtifacts);

  const legacyDraft = createDraft();
  legacyDraft.welcomeText = "Willkommen";
  legacyDraft.logoDataUrl = "data:image/png;base64,iVBORw0KGgo=";
  const legacy = await generateSnapshot(legacyDraft);
  assert.equal(legacy.sourceDraft.qrLogoEnabled, true);

  const oldSnapshot = JSON.parse(JSON.stringify(legacy));
  delete oldSnapshot.sourceDraft.qrLogoEnabled;
  oldSnapshot.sourceFingerprint = createDraftFingerprint(oldSnapshot.sourceDraft);
  assert.equal(await validateGeneratedSnapshot(oldSnapshot), true);
});

test("snapshot validation checks its version and race, station, commitment, and QR relationships", async () => {
  const generated = await generateSnapshot();
  assert.equal(await validateGeneratedSnapshot(generated), true);

  await assert.rejects(
    validateGeneratedSnapshot({ ...generated, snapshotVersion: 999 }),
    (error) => error instanceof AdminGenerationStoreError &&
      error.code === "unsupported-version"
  );

  const wrongHunt = structuredClone(generated);
  wrongHunt.qrArtifacts[0].payload = wrongHunt.qrArtifacts[0].payload
    .replace(wrongHunt.config.raceId, "r_another-race-id");
  await assert.rejects(validateGeneratedSnapshot(wrongHunt), { code: "corrupt" });

  const wrongStation = structuredClone(generated);
  wrongStation.secrets[0].stationIdentifier = "start_another-station";
  await assert.rejects(validateGeneratedSnapshot(wrongStation), { code: "corrupt" });

  const wrongCommitment = structuredClone(generated);
  const artifact = wrongCommitment.qrArtifacts[0];
  artifact.stationSecret = "different-station-secret";
  wrongCommitment.secrets[0].stationSecret = artifact.stationSecret;
  artifact.payload = createQrPayloadUrl({
    applicationUrl: "https://example.org/hunt/",
    raceId: wrongCommitment.config.raceId,
    stationIdentifier: artifact.station.id,
    stationSecret: artifact.stationSecret
  });
  await assert.rejects(validateGeneratedSnapshot(wrongCommitment), { code: "corrupt" });

  const wrongDraft = structuredClone(generated);
  wrongDraft.sourceDraft.name = "Anderer Entwurf";
  await assert.rejects(validateGeneratedSnapshot(wrongDraft), { code: "corrupt" });
});

test("corrupted stored snapshots are rejected without being deleted or repaired", async () => {
  const idb = createFakeIndexedDb();
  const corrupted = structuredClone(await generateSnapshot());
  corrupted.qrArtifacts[0].stationSecret = "does-not-match";
  idb.putRaw(corrupted);

  await assert.rejects(
    loadGeneratedSnapshot(idb.api),
    (error) => error instanceof AdminGenerationStoreError &&
      error.code === "corrupt"
  );
  assert.equal(idb.getRaw().qrArtifacts[0].stationSecret, "does-not-match");
});

test("unsupported stored snapshot versions are rejected and retained", async () => {
  const idb = createFakeIndexedDb();
  const unsupported = structuredClone(await generateSnapshot());
  unsupported.snapshotVersion = 2;
  idb.putRaw(unsupported);

  await assert.rejects(
    loadGeneratedSnapshot(idb.api),
    (error) => error instanceof AdminGenerationStoreError &&
      error.code === "unsupported-version"
  );
  assert.equal(idb.getRaw().snapshotVersion, 2);
});

test("public JSON excludes generated station secrets and administration data has a separate database", async () => {
  const idb = createFakeIndexedDb();
  const snapshot = await generateSnapshot();
  await saveGeneratedSnapshot(snapshot, idb.api);
  const json = createHuntConfigJson(snapshot.config);

  for (const { stationSecret } of snapshot.secrets) {
    assert.equal(json.includes(stationSecret), false);
  }
  assert.deepEqual(idb.databaseNames(), [ADMIN_GENERATION_DATABASE]);
  assert.notEqual(ADMIN_GENERATION_DATABASE, "schnitzeljagd-participant");
  assert.ok(idb.getRaw());
});

test("failed replacement is atomic and preserves the previous valid snapshot", async () => {
  const idb = createFakeIndexedDb();
  const first = await generateSnapshot();
  const second = await generateSnapshot();
  await saveGeneratedSnapshot(first, idb.api);

  const quotaError = new Error("quota");
  quotaError.name = "QuotaExceededError";
  idb.setWriteError(quotaError);
  await assert.rejects(
    saveGeneratedSnapshot(second, idb.api),
    (error) => error instanceof AdminGenerationStoreError &&
      error.code === "quota-exceeded"
  );
  idb.setWriteError(null);
  assert.deepEqual(await loadGeneratedSnapshot(idb.api), first);
});

test("IndexedDB unavailable, open errors, read errors, and transaction errors are surfaced", async () => {
  await assert.rejects(
    loadGeneratedSnapshot(null),
    (error) => error instanceof AdminGenerationStoreError &&
      error.code === "unavailable"
  );

  const openFailure = createFakeIndexedDb();
  openFailure.setOpenError(true);
  await assert.rejects(
    loadGeneratedSnapshot(openFailure.api),
    { code: "open-failed" }
  );

  const blocked = createFakeIndexedDb();
  blocked.setBlocked(true);
  await assert.rejects(
    loadGeneratedSnapshot(blocked.api),
    { code: "blocked" }
  );

  const readFailure = createFakeIndexedDb();
  readFailure.setReadError(true);
  await assert.rejects(
    loadGeneratedSnapshot(readFailure.api),
    { code: "read-failed" }
  );

  const writeFailure = createFakeIndexedDb();
  writeFailure.setWriteError(new Error("transaction failed"));
  await assert.rejects(
    saveGeneratedSnapshot(await generateSnapshot(), writeFailure.api),
    { code: "transaction-failed" }
  );
});
