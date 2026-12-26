import { createCleanContext, test, expect } from "./fixtures.js";
import {
  createTestQrUrl,
  injectTestHuntConfig,
  testHuntConfig,
  testSecrets,
  useTestHuntConfig
} from "./race-fixture.js";
import { readFile } from "node:fs/promises";

function station(kind, number = undefined) {
  return testHuntConfig.stations.find((item) =>
    item.kind === kind && (number === undefined || item.number === number)
  );
}

test("participant starts, advances, completes, restores, exports, and resets", async ({ offlinePage: page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.clock.install({ time: new Date("2025-03-01T10:00:00.000Z") });
  await injectTestHuntConfig(page);
  await page.goto(createTestQrUrl(page, station("start"), testSecrets.start));

  const notification = page.locator("#notification");
  await expect(page.locator("#running-view")).toBeVisible();
  await expect(page.locator("#completed-count")).toHaveText("0/3 Stationen abgeschlossen");
  await expect(notification).toHaveText("Die Jagd beginnt!");
  await expect(page.locator("#scan-history-details")).not.toHaveAttribute("open", "");
  await expect(page.locator("#station-overview-details")).not.toHaveAttribute("open", "");
  await page.locator("#station-overview-title").click();
  await expect(page.locator("#station-overview-details")).toHaveAttribute("open", "");
  await expect(page.locator("#station-overview li")).toHaveCount(3);
  await expect(page.locator("#station-overview li").first())
    .toContainText("Die erste Teststation.");
  await page.locator("#station-overview-title").click();
  await expect(page.locator("#station-overview-details")).not.toHaveAttribute("open", "");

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
  await expect(page.locator("#completion-confetti")).toBeVisible();
  await expect(page.locator("#completion-confetti .confetti-piece")).toHaveCount(48);
  await expect(page.locator("#scan-history-details")).not.toHaveAttribute("open", "");
  await expect(page.locator("#station-overview-details")).not.toHaveAttribute("open", "");
  for (const button of [
    page.getByRole("button", { name: "Ergebnis speichern" }),
    page.getByRole("button", { name: "Neustart" })
  ]) {
    const bounds = await button.boundingBox();
    expect(Math.abs(bounds.x + bounds.width / 2 - 187.5)).toBeLessThan(1);
  }
  const footerBounds = await page.locator(".site-footer").boundingBox();
  expect(footerBounds.y + footerBounds.height).toBe(812);

  await page.evaluate(() => {
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: undefined
    });
  });
  await page.locator("#primary-action").click();
  await expect(page.locator("#notification")).toHaveText(
    "Teilen wird von diesem Browser nicht unterstützt. Du kannst dein Ergebnis als PNG herunterladen."
  );
  await expect(page.getByRole("button", { name: "Ergebnis speichern" }))
    .toBeVisible();

  await page.reload();
  await expect(page.locator("#completion-confetti")).toBeHidden();
  await expect(page.locator("#completed-view")).toBeVisible();
  await expect(page.locator("#notification")).toBeHidden();
  await expect(page.locator("#final-count")).toHaveText("3/3 Stationen abgeschlossen");
  await expect(page.locator("#scan-history-details")).not.toHaveAttribute("open", "");

  await page.locator("#scan-history-title").click();
  await expect(page.locator("#scan-history-details")).toHaveAttribute("open", "");
  await expect(page.locator("#scan-history li")).toHaveCount(4);
  await page.locator("#scan-history-title").click();
  await expect(page.locator("#scan-history-details")).not.toHaveAttribute("open", "");

  const pngDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Ergebnis speichern" }).click();
  const pngDownload = await pngDownloadPromise;
  expect(pngDownload.suggestedFilename()).toMatch(/\.png$/);
  const pngBytes = await readFile(await pngDownload.path());
  expect(pngBytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  await expect(page.locator("#notification")).toHaveText("Das Ergebnis wurde als PNG heruntergeladen.");

  await page.getByRole("button", { name: "Neustart" }).click();
  await expect(page.locator("#reset-dialog")).toBeVisible();
  await expect(page.locator("#reset-title"))
    .toHaveText("Willst du wirklich von vorne beginnen?");
  await expect(page.locator("#reset-warning"))
    .toHaveText("Dein bisheriger Fortschritt geht verloren.");
  await page.getByRole("button", { name: "Nein" }).click();
  await expect(page.locator("#completed-view")).toBeVisible();
  await page.getByRole("button", { name: "Neustart" }).click();
  await page.getByRole("button", { name: "Ja", exact: true }).click();
  await expect(page.locator("#welcome-view")).toBeVisible();
});

test("participant displays configured German welcome text and embedded logo", async ({ isolatedPage: page }) => {
  const logo = await readFile(new URL("../assets/fuchsjagd/logo.png", import.meta.url));
  const config = {
    ...testHuntConfig,
    welcomeText: "Willkommen zu unserer Schnitzeljagd!",
    logoDataUrl: `data:image/png;base64,${logo.toString("base64")}`
  };
  await useTestHuntConfig(page, () => config);
  await page.goto("/index.html");

  await expect(page.locator("#welcome-text"))
    .toHaveText("Willkommen zu unserer Schnitzeljagd!");
  await expect(page.locator("#race-logo"))
    .toHaveAttribute("alt", "Logo der Schnitzeljagd");
  await expect(page.locator("#race-logo-container")).toBeVisible();
  expect(await page.locator("#race-logo-container").evaluate((element) =>
    getComputedStyle(element).width
  )).toBe("150.391px");
  await expect.poll(() => page.locator("#race-logo").evaluate((image) =>
    image.complete && image.naturalWidth > 0
  )).toBe(true);
});

test("participant can hide the optional welcome-page logo", async ({ isolatedPage: page }) => {
  const config = {
    ...testHuntConfig,
    logoDataUrl: "data:image/png;base64,iVBORw0KGgo=",
    participantLogoEnabled: false
  };
  await useTestHuntConfig(page, () => config);
  await page.goto("/index.html");

  await expect(page.locator("#race-logo-container")).toBeHidden();
  await expect(page.locator("#welcome-text"))
    .toHaveText("Scanne den Startcode, um loszulegen.");
});

test("Fuchsjagd graphics render without distortion and are available offline", async ({ offlinePage: page }) => {
  const config = JSON.parse(await readFile(
    new URL("../race.config.json", import.meta.url),
    "utf8"
  ));
  await useTestHuntConfig(page, () => config);
  await page.goto("/index.html");

  const huntLogo = page.locator("#race-logo");
  await expect.poll(() => huntLogo.evaluate((image) =>
    image.complete && image.naturalWidth > 0
  )).toBe(true);
  const logoDimensions = await huntLogo.evaluate((image) => ({
    width: image.naturalWidth,
    height: image.naturalHeight
  }));
  expect(logoDimensions.width).toBeGreaterThan(0);
  expect(logoDimensions.height).toBeGreaterThan(0);
  await expect(page.locator("#race-illustration")).toHaveCount(0);

  await page.setViewportSize({ width: 320, height: 800 });
  expect(await page.evaluate(() =>
    document.documentElement.scrollWidth <= document.documentElement.clientWidth
  )).toBe(true);

  const assets = [
    "/assets/fuchsjagd/icon-192.png",
    "/assets/fuchsjagd/icon-512.png",
    "/assets/fuchsjagd/icon-maskable-512.png",
    "/assets/fuchsjagd/logo.png"
  ];
  await expect.poll(() => page.evaluate(() =>
    navigator.serviceWorker.controller !== null
  )).toBe(true);
  await page.reload();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    return true;
  });
  await page.context().setOffline(true);
  const offlineStatuses = await page.evaluate(async (paths) => Promise.all(
    paths.map(async (path) => (await fetch(path)).status)
  ), assets);
  expect(offlineStatuses).toEqual(assets.map(() => 200));
});

test("participant action slot stays aligned without horizontal overflow across target widths", async ({ isolatedPage: page }) => {
  await page.clock.install({ time: new Date("2025-03-03T10:00:00.000Z") });
  await injectTestHuntConfig(page);
  await page.goto("/index.html");

  const widths = [320, 375, 390, 430, 768];
  const actionSlot = page.locator(".participant-action-slot");
  const actionTops = new Map();
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() =>
      document.documentElement.scrollWidth <= document.documentElement.clientWidth
    )).toBe(true);
    actionTops.set(width, (await actionSlot.boundingBox()).y);
  }

  await page.goto(createTestQrUrl(page, station("start"), testSecrets.start));
  await expect(page.locator("#running-view")).toBeVisible();
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() =>
      document.documentElement.scrollWidth <= document.documentElement.clientWidth
    )).toBe(true);
    expect((await actionSlot.boundingBox()).y).toBe(actionTops.get(width));
  }

  await page.goto(createTestQrUrl(page, station("station", 1), testSecrets.station1));
  await expect(page.locator("#completed-count")).toHaveText("1/3 Stationen abgeschlossen");
  await page.goto(createTestQrUrl(page, station("station", 2), testSecrets.station2));
  await expect(page.locator("#completed-count")).toHaveText("2/3 Stationen abgeschlossen");
  await page.goto(createTestQrUrl(page, station("finish"), testSecrets.finish));
  await expect(page.locator("#completed-view")).toBeVisible();
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() =>
      document.documentElement.scrollWidth <= document.documentElement.clientWidth
    )).toBe(true);
    expect((await actionSlot.boundingBox()).y).toBe(actionTops.get(width));
  }
});

test("maximum-duration countdown shows a single overrun notification and does not replay after reload", async ({ offlinePage: page }) => {
  await page.clock.install({ time: new Date("2025-03-04T10:00:00.000Z") });
  const limitedHunt = { ...testHuntConfig, maxDurationMinutes: 1 };
  await injectTestHuntConfig(page, limitedHunt);
  await page.goto(createTestQrUrl(page, station("start"), testSecrets.start));
  const countdown = page.locator("#time-limit-countdown");
  await expect(countdown).toBeVisible();
  const initialCountdown = await countdown.textContent();
  const secondsRemaining = initialCountdown
    .match(/Noch 00:(\d{2}):(\d{2})$/)
    .slice(1)
    .reduce((seconds, value) => seconds * 60 + Number(value), 0);
  expect(secondsRemaining).toBeGreaterThan(1);
  await page.clock.fastForward((secondsRemaining - 1) * 1000);
  await expect(page.locator("#time-limit-countdown")).toHaveText("Noch 00:00:01");
  await page.clock.fastForward(2_000);
  await expect(page.locator("#running-progress-card")).toHaveClass(/overdue/);
  await expect(page.locator("#time-limit-countdown")).toHaveText("-00:00:01");
  await expect(page.locator("#notification")).toHaveText("Zeitlimit überschritten");

  await page.reload();
  await expect(page.locator("#time-limit-countdown")).toHaveText("-00:00:01");
  await expect(page.locator("#running-progress-card")).toHaveClass(/overdue/);
  await expect(page.locator("#notification")).toBeHidden();

  await page.goto(createTestQrUrl(page, station("station", 1), testSecrets.station1));
  await expect(page.locator("#completed-count")).toHaveText("1/3 Stationen abgeschlossen");
  await page.goto(createTestQrUrl(page, station("station", 2), testSecrets.station2));
  await expect(page.locator("#completed-count")).toHaveText("2/3 Stationen abgeschlossen");
  await page.goto(createTestQrUrl(page, station("finish"), testSecrets.finish));
  await expect(page.locator("#completed-time-limit")).toHaveText("Zeitlimit überschritten");
  await expect(page.locator("#completed-view")).toBeVisible();
  const finalDuration = await page.locator("#final-duration").textContent();
  await page.clock.fastForward(5_000);
  await expect(page.locator("#final-duration")).toHaveText(finalDuration);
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
  }, { config: testHuntConfig, timestamp: startTimestamp });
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
  await page.getByRole("button", { name: "Ergebnis speichern" }).click();
  const pngDownload = await pngDownloadPromise;
  expect(pngDownload.suggestedFilename()).toMatch(/\.png$/);
  const pngBytes = await readFile(await pngDownload.path());
  expect(pngBytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));

  await page.getByRole("button", { name: "Neustart" }).click();
  await expect(page.locator("#reset-dialog")).toBeVisible();
  await page.getByRole("button", { name: "Ja", exact: true }).click();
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
  await useTestHuntConfig(page);
  for (const route of ["/index.html", "/admin.html", "/privacy.html", "/imprint.html"]) {
    await page.goto(route);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex,nofollow");
    await expect(page.getByRole("link", { name: "Datenschutz", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Impressum", exact: true })).toBeVisible();
  }

  await page.goto("/index.html");
  await expect(page.getByRole("link", { name: /Administration/ })).toHaveCount(0);
});
