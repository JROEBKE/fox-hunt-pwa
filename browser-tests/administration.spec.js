import { test, expect } from "./fixtures.js";
import { testHuntConfig, useTestHuntConfig } from "./race-fixture.js";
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

async function decodeQrPreview(page, index = 0) {
  return page.evaluate(async (canvasIndex) => {
    await import("./vendor/jsQR.js");
    const canvas = document.querySelectorAll("#qr-previews canvas")[canvasIndex];
    const image = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
    const decoded = globalThis.jsQR(image.data, image.width, image.height);
    return decoded?.data ?? null;
  }, index);
}

test("administration edits stations and manages local drafts", async ({ isolatedPage: page }) => {
  await useTestHuntConfig(page);
  await page.goto("/admin.html");

  const huntName = page.getByRole("textbox", { name: "Name der Fuchsjagd" });
  await expect(huntName).toHaveValue(testHuntConfig.name);
  await huntName.fill("Meine Test-Schnitzeljagd");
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
  await expect(huntName).toHaveValue("Meine Test-Schnitzeljagd");
  await expect(page.locator("#station-name-0")).toHaveValue("Museum");

  await huntName.fill("Nicht gespeicherter Name");
  page.once("dialog", async (dialog) => {
    expect(dialog.type()).toBe("confirm");
    await dialog.accept();
  });
  await page.getByRole("button", { name: "Entwurf laden" }).click();
  await expect(huntName).toHaveValue("Meine Test-Schnitzeljagd");
  await expect(page.locator("#station-name-0")).toHaveValue("Museum");

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Änderungen verwerfen" }).click();
  await expect(huntName).toHaveValue(testHuntConfig.name);
  await expect(page.locator("#station-name-0")).toHaveValue("Station 1");
});

test("administration saves, restores, and discards welcome text and a validated logo", async ({ isolatedPage: page }) => {
  await useTestHuntConfig(page);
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
    buffer: await readFile(new URL("../assets/fuchsjagd/logo.png", import.meta.url))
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

test("Fuchsjagd example enables the bundled logo on the welcome page and QR codes by default", async ({ isolatedPage: page }) => {
  const config = JSON.parse(await readFile(
    new URL("../race.config.json", import.meta.url),
    "utf8"
  ));
  await useTestHuntConfig(page, () => config);
  await page.goto("/admin.html");

  await expect(page.locator("#race-logo-preview-container")).toBeVisible();
  await expect(page.locator("#qr-race-logo-preview-container")).toBeVisible();
  await expect(page.locator("#participant-logo-enabled")).toBeChecked();
  await expect(page.locator("#qr-logo-enabled")).toBeEnabled();
  await expect(page.locator("#qr-logo-enabled")).toBeChecked();

  await page.getByRole("button", { name: "Fuchsjagd generieren" }).click();
  const generation = await readStoredGenerationSnapshot(page);
  const qrLogoBytes = await readFile(
    new URL("../assets/fuchsjagd/qr-logo.png", import.meta.url)
  );
  expect(generation.sourceDraft.participantLogoEnabled).toBe(true);
  expect(generation.sourceDraft.qrLogoEnabled).toBe(true);
  expect(generation.config.logoDataUrl).toBe(config.logoDataUrl);
  expect(generation.config.qrLogoDataUrl)
    .toBe(`data:image/png;base64,${qrLogoBytes.toString("base64")}`);
  for (let index = 0; index < generation.qrArtifacts.length; index += 1) {
    expect(await decodeQrPreview(page, index)).toBe(generation.qrArtifacts[index].payload);
  }

  await page.locator("#participant-logo-enabled").uncheck();
  await expect.poll(async () =>
    (await readStoredGenerationSnapshot(page)).config.participantLogoEnabled
  ).toBe(false);
  const hiddenLogoGeneration = await readStoredGenerationSnapshot(page);
  expect(hiddenLogoGeneration.config.raceId).toBe(generation.config.raceId);
  expect(hiddenLogoGeneration.secrets).toEqual(generation.secrets);
  expect(hiddenLogoGeneration.qrArtifacts).toEqual(generation.qrArtifacts);
  await page.getByRole("button", { name: "Entwurf speichern" }).click();
  await expect(page.locator("#save-status")).toHaveText("Entwurf gespeichert");
  await page.reload();
  await expect(page.locator("#participant-logo-enabled")).not.toBeChecked();
  await expect(page.locator("#qr-logo-enabled")).toBeChecked();
});

test("administration detects a published configuration conflict and offers both choices", async ({ isolatedPage: page }) => {
  let published = structuredClone(testHuntConfig);
  await useTestHuntConfig(page, () => published);
  await page.goto("/admin.html");

  await page.getByRole("textbox", { name: "Name der Fuchsjagd" }).fill("Gespeicherter Entwurf");
  await page.getByRole("button", { name: "Entwurf speichern" }).click();
  await expect(page.locator("#save-status")).toHaveText("Entwurf gespeichert");

  published = {
    ...structuredClone(testHuntConfig),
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
  await useTestHuntConfig(page);
  await page.goto("/admin.html");
  await expect(page.locator("#qr-logo-enabled")).toBeEnabled();
  await expect(page.locator("#qr-logo-enabled")).toBeChecked();
  await page.locator("#qr-logo-enabled").uncheck();
  await page.getByRole("textbox", { name: "Begrüßungstext" })
    .fill("Willkommen zur generierten Testjagd!");
  await page.locator("#race-logo").setInputFiles({
    name: "logo.png",
    mimeType: "image/png",
    buffer: await readFile(new URL("../assets/fuchsjagd/logo.png", import.meta.url))
  });
  await expect(page.locator("#race-logo-preview-container")).toBeVisible();
  await page.getByRole("button", { name: "Fuchsjagd generieren" }).click();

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
  expect(generatedConfig.raceId).not.toBe(testHuntConfig.raceId);
  expect(generatedConfig.stations).toHaveLength(4);
  expect(generatedConfig.welcomeText).toBe("Willkommen zur generierten Testjagd!");
  expect(generatedConfig.logoDataUrl).toMatch(/^data:image\/png;base64,/);
  expect(jsonText).not.toContain("test-start-secret-001");
  expect(jsonText).not.toContain("test-station-secret-001");
  const generatedSnapshot = await readStoredGenerationSnapshot(page);
  expect(generatedSnapshot.config).toEqual(generatedConfig);
  expect(generatedSnapshot.qrArtifacts).toHaveLength(4);
  expect(generatedSnapshot.sourceDraft.qrLogoEnabled).toBe(false);
  for (let index = 0; index < generatedSnapshot.qrArtifacts.length; index += 1) {
    expect(await decodeQrPreview(page, index)).toBe(generatedSnapshot.qrArtifacts[index].payload);
  }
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
  expect(pdfBytes.toString("utf8")).not.toContain(generatedConfig.raceId);

  await page.reload();
  await expect(page.locator("#saved-generation-status")).toHaveText("Gespeicherte Schnitzeljagd verfügbar");
  expect(await readStoredGenerationSnapshot(page)).toEqual(generatedSnapshot);
  await expect(page.getByRole("button", { name: "Gespeicherte Fuchsjagd laden" })).toBeVisible();
  await expect(page.locator("#generation-actions")).toBeHidden();
  await page.getByRole("button", { name: "Gespeicherte Fuchsjagd laden" }).click();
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
  await expect(page.getByRole("button", { name: "Gespeicherte Fuchsjagd laden" })).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Gespeicherte Fuchsjagd laden" }).click();
  await expect(page.locator("#station-name-0")).toHaveValue("Station 1");
  await expect(page.locator("#qr-previews canvas")).toHaveCount(4);

  await page.getByRole("button", { name: "Fuchsjagd generieren" }).click();
  await expect(page.getByRole("dialog", { name: "Gespeicherte Fuchsjagd ersetzen?" })).toBeVisible();
  await page.getByRole("button", { name: "Abbrechen" }).click();
  await expect(page.locator("#saved-generation-status")).toHaveText("Gespeicherte Schnitzeljagd verfügbar");
  await page.getByRole("button", { name: "Fuchsjagd generieren" }).click();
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

test("QR logo setting persists, decodes, embeds in PDF, and restores exactly", async ({ isolatedPage: page }) => {
  await useTestHuntConfig(page);
  await page.goto("/admin.html");
  await expect(page.locator("#qr-logo-enabled")).toBeEnabled();
  await expect(page.locator("#qr-logo-enabled")).toBeChecked();
  await page.locator("#race-logo").setInputFiles({
    name: "logo.png",
    mimeType: "image/png",
    buffer: await readFile(new URL("../assets/fuchsjagd/logo.png", import.meta.url))
  });
  await page.locator("#qr-race-logo").setInputFiles({
    name: "qr-logo.png",
    mimeType: "image/png",
    buffer: await readFile(new URL("../assets/fuchsjagd/qr-logo.png", import.meta.url))
  });

  const qrLogoSetting = page.getByRole("checkbox", {
    name: "Logo in QR-Codes anzeigen"
  });
  await expect(qrLogoSetting).toBeEnabled();
  await expect(qrLogoSetting).toBeChecked();
  await qrLogoSetting.uncheck();
  await page.getByRole("button", { name: "Entwurf speichern" }).click();
  await expect(page.locator("#save-status")).toHaveText("Entwurf gespeichert");
  await page.reload();
  await expect(qrLogoSetting).not.toBeChecked();
  await expect(page.locator("#qr-race-logo-preview-container")).toBeVisible();

  await page.getByRole("button", { name: "Fuchsjagd generieren" }).click();
  await expect(page.locator("#qr-previews canvas")).toHaveCount(4);
  const standardGeneration = await readStoredGenerationSnapshot(page);
  const standardImages = await page.locator("#qr-previews canvas").evaluateAll((canvases) =>
    canvases.map((canvas) => canvas.toDataURL())
  );
  await qrLogoSetting.check();
  await expect.poll(() => decodeQrPreview(page)).not.toBeNull();
  const generated = await readStoredGenerationSnapshot(page);
  expect(generated.sourceDraft.qrLogoEnabled).toBe(true);
  expect(generated.config.raceId).toBe(standardGeneration.config.raceId);
  expect(generated.config.logoDataUrl).toMatch(/^data:image\/png;base64,/);
  expect(generated.config.qrLogoDataUrl).toMatch(/^data:image\/png;base64,/);
  expect(Object.hasOwn(generated.config, "qrLogoEnabled")).toBe(false);
  expect(generated.secrets).toEqual(standardGeneration.secrets);
  expect(generated.qrArtifacts).toEqual(standardGeneration.qrArtifacts);
  for (let index = 0; index < generated.qrArtifacts.length; index += 1) {
    expect(await decodeQrPreview(page, index)).toBe(generated.qrArtifacts[index].payload);
  }
  const backingPixel = await page.evaluate(async () => {
    const { createQrRenderPlan } = await import("./src/qr-renderer.js");
    const canvas = document.querySelector("#qr-previews canvas");
    const image = new Image();
    image.src = document.querySelector("#qr-race-logo-preview").src;
    await image.decode();
    const plan = createQrRenderPlan(
      "sample payload",
      canvas.width,
      { logoDataUrl: image.src, includeLogo: true },
      { width: image.naturalWidth, height: image.naturalHeight }
    );
    if (plan.logoPlacement.width !== canvas.width * 0.25) {
      throw new Error("QR center logo is not rendered at the expected enlarged size.");
    }
    const x = Math.floor(plan.logoPlacement.x + 1);
    const y = Math.floor(canvas.height / 2);
    return [...canvas.getContext("2d").getImageData(x, y, 1, 1).data];
  });
  expect(backingPixel).toEqual([255, 255, 255, 255]);
  const previewImages = await page.locator("#qr-previews canvas").evaluateAll((canvases) =>
    canvases.map((canvas) => canvas.toDataURL())
  );
  expect(previewImages).not.toEqual(standardImages);
  await page.getByRole("button", { name: "Entwurf speichern" }).click();
  await expect(page.locator("#save-status")).toHaveText("Entwurf gespeichert");

  const pdfDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "QR-Codes als PDF herunterladen" }).click();
  const pdfDownload = await pdfDownloadPromise;
  const pdf = await readFile(await pdfDownload.path(), "latin1");
  const pdfBytes = await readFile(await pdfDownload.path());
  expect(pdf).toContain("/Subtype /Image");
  expect(pdf).toContain("/DCTDecode");
  expect(pdf).toContain("/Logo Do");
  expect(pdf).not.toContain(generated.config.raceId);
  expect(pdf).not.toContain("https://");
  const titleLine = pdf.match(/\/F1 18 Tf\n([\d.]+) 790 Td\n(\([^\n]*\)) Tj/);
  expect(titleLine).not.toBeNull();
  expect(Number(titleLine[1])).toBeGreaterThan(150);
  expect(Number(titleLine[1])).toBeLessThan(250);
  expect(titleLine[2]).not.toContain("?");

  await page.reload();
  await expect(qrLogoSetting).toBeChecked();
  await page.getByRole("button", { name: "Gespeicherte Fuchsjagd laden" }).click();
  await expect(page.locator("#qr-previews canvas")).toHaveCount(4);
  const restoredImages = await page.locator("#qr-previews canvas").evaluateAll((canvases) =>
    canvases.map((canvas) => canvas.toDataURL())
  );
  expect(restoredImages).toEqual(previewImages);
  const restored = await readStoredGenerationSnapshot(page);
  expect(restored.qrArtifacts).toEqual(generated.qrArtifacts);
  expect(restored.secrets).toEqual(generated.secrets);
  const restoredPdfDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "QR-Codes als PDF herunterladen" }).click();
  const restoredPdfDownload = await restoredPdfDownloadPromise;
  expect(await readFile(await restoredPdfDownload.path())).toEqual(pdfBytes);
  await page.getByRole("button", { name: "Logo entfernen", exact: true }).click();
  await expect(qrLogoSetting).toBeEnabled();
  await expect(qrLogoSetting).toBeChecked();
  await page.getByRole("button", { name: "QR-Code-Logo entfernen" }).click();
  await expect(qrLogoSetting).toBeDisabled();
  await expect(qrLogoSetting).not.toBeChecked();
});

test("administration maximum duration persists through generation and participant countdown", async ({ isolatedPage: page }) => {
  await useTestHuntConfig(page);
  await page.goto("/admin.html");

  const duration = page.getByRole("spinbutton", { name: "Maximale Dauer in Minuten" });
  await duration.fill("15");
  await page.getByRole("button", { name: "Entwurf speichern" }).click();
  await expect(page.locator("#save-status")).toHaveText("Entwurf gespeichert");

  await page.reload();
  await expect(duration).toHaveValue("15");

  await page.getByRole("button", { name: "Fuchsjagd generieren" }).click();
  await expect(page.locator("#saved-generation-status")).toHaveText("Generierte Schnitzeljagd gespeichert");

  const jsonDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Konfiguration herunterladen" }).click();
  const jsonDownload = await jsonDownloadPromise;
  const generatedConfig = JSON.parse(
    await readFile(await jsonDownload.path(), "utf8")
  );
  expect(generatedConfig.maxDurationMinutes).toBe(15);
  const generated = await readStoredGenerationSnapshot(page);

  await useTestHuntConfig(page, () => generatedConfig);
  await page.clock.install({ time: new Date("2025-04-01T10:00:00.000Z") });
  const startArtifact = generated.qrArtifacts.find(
    (artifact) => artifact.station.kind === "start"
  );
  await page.goto(startArtifact.payload);
  await expect(page.locator("#running-view")).toBeVisible();
  await expect(page.locator("#time-limit-countdown")).toBeVisible();
  await expect(page.locator("#time-limit-countdown"))
    .toContainText(/Noch 00:(14|15):[0-5]\d/);

  await page.getByRole("button", { name: "Neustart" }).click();
  await page.getByRole("button", { name: "Ja", exact: true }).click();
  await expect(page.locator("#welcome-view")).toBeVisible();

  await page.goto("/admin.html");
  await page.reload();
  await expect(duration).toHaveValue("15");
  await duration.fill("");
  await page.getByRole("button", { name: "Entwurf speichern" }).click();
  await expect(page.locator("#save-status")).toHaveText("Entwurf gespeichert");

  await page.getByRole("button", { name: "Fuchsjagd generieren" }).click();
  await expect(page.getByRole("dialog", { name: "Gespeicherte Fuchsjagd ersetzen?" }))
    .toBeVisible();
  await page.getByRole("button", { name: "Neu generieren" }).click();
  await expect(page.locator("#saved-generation-status")).toHaveText("Generierte Schnitzeljagd gespeichert");

  const clearedJsonDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Konfiguration herunterladen" }).click();
  const clearedJsonDownload = await clearedJsonDownloadPromise;
  const clearedConfig = JSON.parse(
    await readFile(await clearedJsonDownload.path(), "utf8")
  );
  expect(clearedConfig.maxDurationMinutes).toBe(null);
  const cleared = await readStoredGenerationSnapshot(page);

  await useTestHuntConfig(page, () => clearedConfig);
  const clearedStart = cleared.qrArtifacts.find(
    (artifact) => artifact.station.kind === "start"
  );
  await page.goto(clearedStart.payload);
  await expect(page.locator("#running-view")).toBeVisible();
  await expect(page.locator("#time-limit-countdown")).toBeHidden();
});
