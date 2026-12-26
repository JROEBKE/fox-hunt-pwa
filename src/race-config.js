import { validateHuntLogoDataUrl } from "./race-logo.js";

const SUPPORTED_SCHEMA_VERSION = "1.0";
const HUNT_ID_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;
const COMMITMENT_PATTERN = /^[a-f0-9]{64}$/;

export function validateHuntConfig(config) {
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    return { valid: false, errors: ["Die Konfiguration muss ein JSON-Objekt sein."] };
  }

  const errors = [];
  const allowedTopLevelProperties = new Set([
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
    "stations"
  ]);
  const allowedStationProperties = new Set([
    "id",
    "kind",
    "name",
    "description",
    "secretCommitment",
    "number"
  ]);

  for (const property of Object.keys(config)) {
    if (!allowedTopLevelProperties.has(property)) {
      errors.push(`Unbekannte Konfigurations-Eigenschaft: ${property}.`);
    }
  }

  if (config.schemaVersion !== SUPPORTED_SCHEMA_VERSION) {
    errors.push(`Nicht unterstützte Schema-Version: ${String(config.schemaVersion)}.`);
  }
  if (typeof config.raceId !== "string" || !HUNT_ID_PATTERN.test(config.raceId)) {
    errors.push("Die Race-ID hat ein ungültiges Format.");
  }
  if (typeof config.name !== "string" || config.name.trim().length === 0) {
    errors.push("Der Name der Schnitzeljagd fehlt.");
  }
  if (
    Object.prototype.hasOwnProperty.call(config, "welcomeText") &&
    (
      typeof config.welcomeText !== "string" ||
      config.welcomeText.length > 250
    )
  ) {
    errors.push("Der Begrüßungstext muss höchstens 250 Zeichen lang sein.");
  }
  if (Object.prototype.hasOwnProperty.call(config, "logoDataUrl")) {
    const logoValidation = validateHuntLogoDataUrl(config.logoDataUrl);
    if (!logoValidation.valid) {
      errors.push(logoValidation.code === "too-large"
        ? "Das Logo darf höchstens 512 KiB groß sein."
        : "Das Logo muss eine gültige PNG-, JPEG- oder WebP-Datei sein.");
    }
  }
  if (
    Object.prototype.hasOwnProperty.call(config, "participantLogoEnabled") &&
    typeof config.participantLogoEnabled !== "boolean"
  ) {
    errors.push("Die Startseiten-Logo-Einstellung muss ein Boolean sein.");
  }
  if (
    config.participantLogoEnabled === true &&
    typeof config.logoDataUrl !== "string"
  ) {
    errors.push("Für das Startseiten-Logo muss ein Logo vorhanden sein.");
  }
  if (Object.prototype.hasOwnProperty.call(config, "qrLogoDataUrl")) {
    const logoValidation = validateHuntLogoDataUrl(config.qrLogoDataUrl);
    if (!logoValidation.valid) {
      errors.push(logoValidation.code === "too-large"
        ? "Das QR-Code-Logo darf höchstens 512 KiB groß sein."
        : "Das QR-Code-Logo muss eine gültige PNG-, JPEG- oder WebP-Datei sein.");
    }
  }
  if (
    Object.prototype.hasOwnProperty.call(config, "illustrationUrl") &&
    config.illustrationUrl !== "./assets/fuchsjagd/illustration.png"
  ) {
    errors.push("Die alte Illustrations-Einstellung ist ungültig.");
  }
  if (typeof config.isSample !== "boolean") {
    errors.push("Der Wert isSample muss ein Boolean sein.");
  }
  if (
    config.maxDurationMinutes !== null &&
    (
      !Number.isInteger(config.maxDurationMinutes) ||
      config.maxDurationMinutes <= 0
    )
  ) {
    errors.push("maxDurationMinutes muss null oder eine positive ganze Zahl sein.");
  }
  if (!Array.isArray(config.stations) || config.stations.length === 0) {
    errors.push("Die Stationsliste fehlt.");
  } else {
    const seenIds = new Set();
    let startCount = 0;
    let finishCount = 0;

    for (const [index, station] of config.stations.entries()) {
      const label = `Station an Index ${index}`;
      if (!station || typeof station !== "object" || Array.isArray(station)) {
        errors.push(`${label} muss ein Objekt sein.`);
        continue;
      }
      for (const property of Object.keys(station)) {
        if (!allowedStationProperties.has(property)) {
          errors.push(`${label}: Unbekannte Eigenschaft ${property}.`);
        }
      }
      if (typeof station.id !== "string" || station.id.trim().length === 0) {
        errors.push(`${label}: Die Stations-ID fehlt.`);
      } else if (seenIds.has(station.id)) {
        errors.push(`Die Stations-ID ${station.id} ist doppelt.`);
      } else {
        seenIds.add(station.id);
      }
      if (!["start", "station", "finish"].includes(station.kind)) {
        errors.push(`${label}: Ungültige Stationsart.`);
      } else if (station.kind === "start") {
        startCount += 1;
      } else if (station.kind === "finish") {
        finishCount += 1;
      }
      if (typeof station.name !== "string" || station.name.trim().length === 0) {
        errors.push(`${label}: Der Stationsname fehlt.`);
      }
      if (
        typeof station.description !== "string" ||
        station.description.length > 250
      ) {
        errors.push(`${label}: Die Beschreibung ist leer oder länger als 250 Zeichen.`);
      }
      if (
        typeof station.secretCommitment !== "string" ||
        !COMMITMENT_PATTERN.test(station.secretCommitment)
      ) {
        errors.push(`${label}: Die geheime Stations-Prüfziffer fehlt oder ist ungültig.`);
      }
      if (
        Object.prototype.hasOwnProperty.call(station, "number") &&
        (
          !Number.isInteger(station.number) ||
          station.number < 0
        )
      ) {
        errors.push(`${label}: Die Stationsnummer muss eine nicht-negative ganze Zahl sein.`);
      }
      if (
        Object.prototype.hasOwnProperty.call(station, "secret") ||
        Object.prototype.hasOwnProperty.call(station, "stationSecret")
      ) {
        errors.push(`${label}: Öffentliche Konfiguration darf keine Roh-Geheimnisse enthalten.`);
      }
    }

    if (startCount !== 1) {
      errors.push("Die Konfiguration muss genau eine Startstation enthalten.");
    }
    if (finishCount !== 1) {
      errors.push("Die Konfiguration muss genau eine Zielstation enthalten.");
    }
  }

  return { valid: errors.length === 0, errors };
}

export function huntIdMatchesConfig(scannedHuntId, config) {
  if (typeof scannedHuntId !== "string" || !config) {
    return false;
  }
  const validation = validateHuntConfig(config);
  return validation.valid && scannedHuntId === config.raceId;
}
