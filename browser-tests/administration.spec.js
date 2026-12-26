import { test, expect } from "./fixtures.js";
import { testRace, useTestRaceConfig } from "./race-fixture.js";
import { readFile } from "node:fs/promises";

async function readStoredGenerationSnapshot(page) {
  return page.evaluate(async () => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open("schnitzeljagd-admin", 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const snapshot = await new Promise((resolve, reject) => {
      const request = database
        .transaction("generated-races", "readonly")
        .objectStore("generated-races")
        .get("latest");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    database.close();
    return snapshot;
  });
}

test("administration edits stations and manages local drafts", async ({ isolatedPage: page }) => {
  await useTestRaceConfig(page);
  await page.goto("/admin.html");

  const raceName = page.getByRole("textbox", { name: "Name der Schnitzeljagd" });
  await expect(raceName).toHaveValue(testRace.name);
  await raceName.fill("Meine Test-Schnitzeljagd");
  await page.getByRole("button", { name: "Station hinzufügen" }).click();
  await expect(page.locator("#station-name-2")).toHaveValue("Station 3");
  await page.getByRole("button", { name: "Diese Station entfernen" }).first().click();
  await expect(page.locator(".station-editor")).toHaveCount(2);
  await expect(page.locator("#station-name-0")).toHaveValue("Station 1");
  await expect(page.locator("#station-name-1")).toHaveValue("Station 2");
  await page.locator("#station-name-0").fill("Museum");
  await page.getByRole("button", { name: "Entwurf speichern" }).click();
  await expect(page.locator("#save-status")).toHaveText("Entwurf gespeichert");

  await page.reload();
  await expect(raceName).toHaveValue("Meine Test-Schnitzeljagd");
  await expect(page.locator("#station-name-0")).toHaveValue("Museum");

  await raceName.fill("Nicht gespeicherter Name");
  page.once("dialog", async (dialog) => {
    expect(dialog.type()).toBe("confirm");
    await dialog.accept();
  });
  await page.getByRole("button", { name: "Entwurf laden" }).click();
  await expect(raceName).toHaveValue("Meine Test-Schnitzeljagd");
  await expect(page.locator("#station-name-0")).toHaveValue("Museum");

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Änderungen verwerfen" }).click();
  await expect(raceName).toHaveValue(testRace.name);
  await expect(page.locator("#station-name-0")).toHaveValue("Station 1");
});

test("administration saves, restores, and discards welcome text and a validated logo", async ({ isolatedPage: page }) => {
  await useTestRaceConfig(page);
  await page.goto("/admin.html");

  const welcomeText = page.getByRole("textbox", { name: "Begrüßungstext" });
  await welcomeText.fill("Willkommen zur Browser-Test-Schnitzeljagd!");
  await page.locator("#race-logo").setInputFiles({
    name: "nicht-erlaubt.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from("<svg></svg>")
  });
  await expect(page.locator("#form-errors"))
    .toContainText("PNG-, JPEG- oder WebP-Datei");
  await expect(page.locator("#race-logo-preview-container")).toBeHidden();

  await page.locator("#race-logo").setInputFiles({
    name: "logo.png",
    mimeType: "image/png",
    buffer: await readFile(new URL("../icons/icon-192.png", import.meta.url))
  });
  await expect(page.locator("#race-logo-preview-container")).toBeVisible();
  await page.getByRole("button", { name: "Entwurf speichern" }).click();
  await expect(page.locator("#save-status")).toHaveText("Entwurf gespeichert");

  await page.reload();
  await expect(welcomeText).toHaveValue("Willkommen zur Browser-Test-Schnitzeljagd!");
  await expect(page.locator("#race-logo-preview")).toHaveAttribute(
    "src",
    /^data:image\/png;base64,/
  );
  await welcomeText.fill("Nicht gespeicherter Willkommenstext");
  page.once("dialog", async (dialog) => {
    expect(dialog.type()).toBe("confirm");
    await dialog.accept();
  });
  await page.getByRole("button", { name: "Änderungen verwerfen" }).click();
  await expect(welcomeText).toHaveValue("");
  await expect(page.locator("#race-logo-preview-container")).toBeHidden();
});

test("administration detects a published configuration conflict and offers both choices", async ({ isolatedPage: page }) => {
  let published = structuredClone(testRace);
  await useTestRaceConfig(page, () => published);
  await page.goto("/admin.html");

  await page.getByRole("textbox", { name: "Name der Schnitzeljagd" }).fill("Gespeicherter Entwurf");
  await page.getByRole("button", { name: "Entwurf speichern" }).click();
  await expect(page.locator("#save-status")).toHaveText("Entwurf gespeichert");

  published = {
    ...structuredClone(testRace),
    raceId: "browser-race-0002",
    name: "Neu veröffentlichte Schnitzeljagd"
  };
  await page.reload();
  await expect(page.locator("#configuration-conflict")).toBeVisible();
  await page.getByRole("button", { name: "Bestehenden Entwurf weiter bearbeiten" }).click();
  await expect(page.locator("#configuration-conflict")).toBeHidden();
  await expect(page.locator("#race-name")).toHaveValue("Gespeicherter Entwurf");

  await page.reload();
  await expect(page.locator("#configuration-conflict")).toBeVisible();
  await page.getByRole("button", { name: "Neu veröffentlichte Konfiguration laden" }).click();
  await expect(page.locator("#configuration-conflict")).toBeHidden();
  await expect(page.locator("#race-name")).toHaveValue("Neu veröffentlichte Schnitzeljagd");
});

test("race generation renders QR previews and downloads matching JSON and PDF", async ({ isolatedPage: page }) => {
  await useTestRaceConfig(page);
  await page.goto("/admin.html");
  await page.getByRole("textbox", { name: "Begrüßungstext" })
    .fill("Willkommen zur generierten Testjagd!");
  await page.locator("#race-logo").setInputFiles({
    name: "logo.png",
    mimeType: "image/png",
    buffer: await readFile(new URL("../icons/icon-192.png", import.meta.url))
  });
  await expect(page.locator("#race-logo-preview-container")).toBeVisible();
  await page.getByRole("button", { name: "Schnitzeljagd generieren" }).click();

  await expect(page.locator("#saved-generation-status")).toHaveText("Generierte Schnitzeljagd gespeichert");
  await expect(page.locator("#generation-status")).toContainText("noch nicht veröffentlicht");
  await expect(page.locator("#qr-previews canvas[role='img']")).toHaveCount(4);
  await expect(page.locator("#qr-previews canvas[aria-label^='QR-Code für']")).toHaveCount(4);

  const jsonDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Konfiguration herunterladen" }).click();
  const jsonDownload = await jsonDownloadPromise;
  expect(jsonDownload.suggestedFilename()).toBe("race.config.json");
  const jsonText = await (await import("node:fs/promises")).readFile(await jsonDownload.path(), "utf8");
  const generatedConfig = JSON.parse(jsonText);
  expect(generatedConfig.raceId).not.toBe(testRace.raceId);
  expect(generatedConfig.stations).toHaveLength(4);
  expect(generatedConfig.welcomeText).toBe("Willkommen zur generierten Testjagd!");
  expect(generatedConfig.logoDataUrl).toMatch(/^data:image\/png;base64,/);
  expect(jsonText).not.toContain("test-start-secret-001");
  expect(jsonText).not.toContain("test-station-secret-001");
  const generatedSnapshot = await readStoredGenerationSnapshot(page);
  expect(generatedSnapshot.config).toEqual(generatedConfig);
  expect(generatedSnapshot.qrArtifacts).toHaveLength(4);
  const localStorageText = await page.evaluate(() => JSON.stringify(localStorage));
  for (const { stationSecret } of generatedSnapshot.secrets) {
    expect(localStorageText).not.toContain(stationSecret);
  }
  const databaseNames = await page.evaluate(async () =>
    (await indexedDB.databases()).map((database) => database.name)
  );
  expect(databaseNames).toContain("schnitzeljagd-admin");
  expect(databaseNames).not.toContain("schnitzeljagd-participant");

  const pdfDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "QR-Codes als PDF herunterladen" }).click();
  const pdfDownload = await pdfDownloadPromise;
  expect(pdfDownload.suggestedFilename()).toBe("schnitzeljagd-qr-codes.pdf");
  const pdfBytes = await (await import("node:fs/promises")).readFile(await pdfDownload.path());
  expect(pdfBytes.toString("utf8", 0, 8)).toBe("%PDF-1.4");
  expect(pdfBytes.toString("utf8")).toContain("/Count 4");
  expect(pdfBytes.toString("utf8")).toContain(generatedConfig.raceId);

  await page.reload();
  await expect(page.locator("#saved-generation-status")).toHaveText("Gespeicherte Schnitzeljagd verfügbar");
  expect(await readStoredGenerationSnapshot(page)).toEqual(generatedSnapshot);
  await expect(page.getByRole("button", { name: "Gespeicherte Schnitzeljagd laden" })).toBeVisible();
  await expect(page.locator("#generation-actions")).toBeHidden();
  await page.getByRole("button", { name: "Gespeicherte Schnitzeljagd laden" }).click();
  await expect(page.locator("#qr-previews canvas")).toHaveCount(4);
  await expect(page.locator("#generation-actions")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Begrüßungstext" }))
    .toHaveValue("Willkommen zur generierten Testjagd!");
  await expect(page.locator("#race-logo-preview-container")).toBeVisible();

  const restoredJsonDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Konfiguration herunterladen" }).click();
  const restoredJsonDownload = await restoredJsonDownloadPromise;
  const restoredJsonText = await (await import("node:fs/promises"))
    .readFile(await restoredJsonDownload.path(), "utf8");
  expect(restoredJsonText).toBe(jsonText);

  const restoredPdfDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "QR-Codes als PDF herunterladen" }).click();
  const restoredPdfDownload = await restoredPdfDownloadPromise;
  const restoredPdfBytes = await (await import("node:fs/promises"))
    .readFile(await restoredPdfDownload.path());
  expect(restoredPdfBytes).toEqual(pdfBytes);

  await page.locator("#station-name-0").fill("Bearbeitete Station");
  await expect(page.locator("#generation-actions")).toBeHidden();
  await expect(page.locator("#qr-previews canvas")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Gespeicherte Schnitzeljagd laden" })).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Gespeicherte Schnitzeljagd laden" }).click();
  await expect(page.locator("#station-name-0")).toHaveValue("Station 1");
  await expect(page.locator("#qr-previews canvas")).toHaveCount(4);

  await page.getByRole("button", { name: "Schnitzeljagd generieren" }).click();
  await expect(page.getByRole("dialog", { name: "Gespeicherte Schnitzeljagd ersetzen?" })).toBeVisible();
  await page.getByRole("button", { name: "Abbrechen" }).click();
  await expect(page.locator("#saved-generation-status")).toHaveText("Gespeicherte Schnitzeljagd verfügbar");
  await page.getByRole("button", { name: "Schnitzeljagd generieren" }).click();
  await page.getByRole("button", { name: "Neu generieren" }).click();
  await expect(page.locator("#saved-generation-status")).toHaveText("Generierte Schnitzeljagd gespeichert");

  const replacementJsonDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Konfiguration herunterladen" }).click();
  const replacementJsonDownload = await replacementJsonDownloadPromise;
  const replacementConfig = JSON.parse(await (await import("node:fs/promises"))
    .readFile(await replacementJsonDownload.path(), "utf8"));
  expect(replacementConfig.raceId).not.toBe(generatedConfig.raceId);
  const replacementSnapshot = await readStoredGenerationSnapshot(page);
  expect(replacementSnapshot.config.raceId).toBe(replacementConfig.raceId);
  expect(replacementSnapshot.secrets).not.toEqual(generatedSnapshot.secrets);
});
