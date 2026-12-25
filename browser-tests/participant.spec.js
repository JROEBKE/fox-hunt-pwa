import { createCleanContext, test, expect } from "./fixtures.js";
import {
  createTestQrUrl,
  injectTestRaceConfig,
  testRace,
  testSecrets,
  useTestRaceConfig
} from "./race-fixture.js";
import { readFile } from "node:fs/promises";

function station(kind, number = undefined) {
  return testRace.stations.find((item) =>
    item.kind === kind && (number === undefined || item.number === number)
  );
}

test("participant starts, advances, completes, restores, exports, and resets", async ({ offlinePage: page }) => {
  await page.clock.install({ time: new Date("2025-03-01T10:00:00.000Z") });
  await injectTestRaceConfig(page);
  await page.goto(createTestQrUrl(page, station("start"), testSecrets.start));

  const notification = page.locator("#notification");
  await expect(page.locator("#running-view")).toBeVisible();
  await expect(page.locator("#completed-count")).toHaveText("0/3 Stationen abgeschlossen");
  await expect(notification).toHaveText("Die Jagd beginnt!");
  await expect(page.locator("#scan-history-details")).not.toHaveAttribute("open", "");

  await page.clock.fastForward(2500);
  await expect(page.locator("#elapsed-duration")).toContainText("00:00:02");

  await page.goto(createTestQrUrl(page, station("station"), "wrong-secret"));
  await expect(notification).toHaveText("Der QR-Code wurde nicht erkannt oder ist ungültig.");
  await expect(page.locator("#completed-count")).toHaveText("0/3 Stationen abgeschlossen");

  const stationOneUrl = createTestQrUrl(page, station("station"), testSecrets.station1);
  await page.clock.fastForward(2500);
  await page.goto(stationOneUrl);
  await expect(notification).toHaveText("Station 1 geschafft!");
  await expect(page.locator("#completed-count")).toHaveText("1/3 Stationen abgeschlossen");

  await page.clock.fastForward(7000);
  await expect(notification).toHaveText("Station 1 geschafft!");
  await page.clock.fastForward(3000);
  await expect(notification).toBeHidden();

  await page.goto(stationOneUrl);
  await expect(notification).toHaveText("Diese Station wurde bereits gezählt.");
  await expect(notification).not.toHaveText("Station 1 geschafft!");
  await expect(page.locator("#completed-count")).toHaveText("1/3 Stationen abgeschlossen");

  await page.goto(createTestQrUrl(page, station("finish"), testSecrets.finish));
  await expect(notification).toHaveText("Das Ziel kann erst nach allen Zwischenstationen erreicht werden.");
  await expect(page.locator("#running-view")).toBeVisible();
  await expect(page.locator("#completed-count")).toHaveText("1/3 Stationen abgeschlossen");

  await page.goto(createTestQrUrl(page, station("station", 2), testSecrets.station2));
  await expect(notification).toHaveText("Station 2 gescannt. Weiter so!");
  await expect(page.locator("#completed-count")).toHaveText("2/3 Stationen abgeschlossen");

  await page.goto(createTestQrUrl(page, station("finish"), testSecrets.finish));
  await expect(notification).toHaveText("Ziel erreicht!");
  await expect(page.locator("#completed-view")).toBeVisible();
  await expect(page.locator("#final-count")).toHaveText("3/3 Stationen abgeschlossen");
  await expect(page.locator("#final-duration")).not.toBeEmpty();
  await expect(page.locator("#completed-history-details")).not.toHaveAttribute("open", "");

  await page.reload();
  await expect(page.locator("#completed-view")).toBeVisible();
  await expect(page.locator("#notification")).toBeHidden();
  await expect(page.locator("#final-count")).toHaveText("3/3 Stationen abgeschlossen");
  await expect(page.locator("#completed-history-details")).not.toHaveAttribute("open", "");

  await page.locator("#completed-history-title").click();
  await expect(page.locator("#completed-history-details")).toHaveAttribute("open", "");
  await expect(page.locator("#completed-scan-history li")).toHaveCount(4);
  await page.locator("#completed-history-title").click();
  await expect(page.locator("#completed-history-details")).not.toHaveAttribute("open", "");

  const pngDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Ergebnis als PNG herunterladen" }).click();
  const pngDownload = await pngDownloadPromise;
  expect(pngDownload.suggestedFilename()).toMatch(/\.png$/);
  const pngBytes = await readFile(await pngDownload.path());
  expect(pngBytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  await expect(page.locator("#notification")).toHaveText("Das Ergebnis wurde als PNG heruntergeladen.");

  await page.getByRole("button", { name: "Schnitzeljagd zurücksetzen" }).click();
  await expect(page.locator("#reset-dialog")).toBeVisible();
  await expect(page.locator("#reset-warning")).toContainText("unwiderruflich gelöscht");
  await page.getByRole("button", { name: "Abbrechen" }).click();
  await expect(page.locator("#completed-view")).toBeVisible();
  await page.getByRole("button", { name: "Schnitzeljagd zurücksetzen" }).click();
  await page.getByRole("button", { name: "Zurücksetzen", exact: true }).click();
  await expect(page.locator("#welcome-view")).toBeVisible();
});

test("active participant session continues and completes offline after the shell is installed", async ({ offlinePage: page }) => {
  await page.clock.install({ time: new Date("2025-03-02T10:00:00.000Z") });
  await page.goto("/index.html");
  await page.evaluate(async () => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  const startTimestamp = Date.UTC(2025, 2, 2, 9, 59, 45);
  await page.evaluate(async ({ config, timestamp }) => {
    const session = {
      version: 1,
      raceId: config.raceId,
      configuration: config,
      startTimestamp: timestamp,
      completedStations: [],
      scans: [],
      sections: [],
      status: "running",
      finishTimestamp: null,
      totalElapsedMs: null,
      maximumDurationExceeded: false
    };
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open("schnitzeljagd-participant", 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("race-sessions");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise((resolve, reject) => {
      const transaction = database.transaction("race-sessions", "readwrite");
      transaction.objectStore("race-sessions").put(session, "active");
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
    });
    database.close();
  }, { config: testRace, timestamp: startTimestamp });
  await page.reload();
  await expect(page.locator("#running-view")).toBeVisible();
  await expect(page.locator("#completed-count")).toHaveText("0/3 Stationen abgeschlossen");

  await page.context().setOffline(true);
  await page.goto(createTestQrUrl(page, station("station"), testSecrets.station1));
  await expect(page.locator("#completed-count")).toHaveText("1/3 Stationen abgeschlossen");
  await expect(page.locator("#notification")).toHaveText("Station 1 geschafft!");
  await page.goto(createTestQrUrl(page, station("station", 2), testSecrets.station2));
  await expect(page.locator("#completed-count")).toHaveText("2/3 Stationen abgeschlossen");
  await page.goto(createTestQrUrl(page, station("finish"), testSecrets.finish));
  await expect(page.locator("#completed-view")).toBeVisible();
  await expect(page.locator("#final-count")).toHaveText("3/3 Stationen abgeschlossen");

  const pngDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Ergebnis als PNG herunterladen" }).click();
  const pngDownload = await pngDownloadPromise;
  expect(pngDownload.suggestedFilename()).toMatch(/\.png$/);
  const pngBytes = await readFile(await pngDownload.path());
  expect(pngBytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));

  await page.getByRole("button", { name: "Schnitzeljagd zurücksetzen" }).click();
  await expect(page.locator("#reset-dialog")).toBeVisible();
  await page.getByRole("button", { name: "Zurücksetzen", exact: true }).click();
  await expect(page.locator("#welcome-view")).toBeVisible();

  await page.goto(createTestQrUrl(page, station("start"), testSecrets.start));
  await expect(page.locator("#welcome-view")).toBeVisible();
  await expect(page.locator("#notification")).toContainText("offline nicht verfügbar");

  await page.goto("/privacy.html");
  await expect(page.locator("h1")).toBeVisible();
  await page.goto("/imprint.html");
  await expect(page.locator("h1")).toBeVisible();
  await page.context().setOffline(false);
});

test("participant and legal HTML routes expose noindex and accessible privacy/imprint links", async ({ isolatedPage: page }) => {
  await useTestRaceConfig(page);
  for (const route of ["/index.html", "/admin.html", "/privacy.html", "/imprint.html"]) {
    await page.goto(route);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex,nofollow");
    await expect(page.getByRole("link", { name: "Datenschutz", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Impressum", exact: true })).toBeVisible();
  }

  await page.goto("/index.html");
  await expect(page.getByRole("link", { name: /Administration/ })).toHaveCount(0);
});
