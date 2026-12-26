import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import {
  raceIdMatchesConfig,
  validateRaceConfig
} from "../src/race-config.js";

async function loadExampleConfig() {
  const source = await readFile(
    new URL("../race.config.json", import.meta.url),
    "utf8"
  );
  return JSON.parse(source);
}

test("example race config is valid", async () => {
  const config = await loadExampleConfig();
  assert.deepEqual(validateRaceConfig(config), { valid: true, errors: [] });
});

test("config rejects unsupported schema version", async () => {
  const config = await loadExampleConfig();
  config.schemaVersion = "2.0";
  const result = validateRaceConfig(config);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("Schema-Version")));
});

test("config rejects duplicate station IDs", async () => {
  const config = await loadExampleConfig();
  config.stations[1].id = config.stations[0].id;
  const result = validateRaceConfig(config);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("doppelt")));
});

test("config rejects raw station secrets", async () => {
  const config = await loadExampleConfig();
  config.stations[1].secret = "not-public";
  const result = validateRaceConfig(config);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes("Roh-Geheimnisse")));
});

test("matching race ID succeeds", async () => {
  const config = await loadExampleConfig();
  assert.equal(raceIdMatchesConfig(config.raceId, config), true);
});

test("wrong race ID is rejected", async () => {
  const config = await loadExampleConfig();
  assert.equal(raceIdMatchesConfig("different-race-2026", config), false);
});

test("config rejects unknown top-level properties", async () => {
  const config = await loadExampleConfig();
  config.unexpected = true;
  const result = validateRaceConfig(config);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) =>
    error.includes("Unbekannte Konfigurations-Eigenschaft")
  ));
});

test("config rejects unknown station properties", async () => {
  const config = await loadExampleConfig();
  config.stations[1].unexpected = "value";
  const result = validateRaceConfig(config);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) =>
    error.includes("Unbekannte Eigenschaft unexpected")
  ));
});

test("optional race branding is validated and legacy configs remain valid", async () => {
  const config = await loadExampleConfig();
  const legacy = structuredClone(config);
  delete legacy.participantLogoEnabled;
  assert.equal(validateRaceConfig(legacy).valid, true);

  config.welcomeText = "Willkommen zur Rallye!";
  config.logoDataUrl = "data:image/png;base64,iVBORw0KGgo=";
  config.participantLogoEnabled = true;
  assert.equal(validateRaceConfig(config).valid, true);

  config.welcomeText = "x".repeat(251);
  assert.equal(validateRaceConfig(config).valid, false);
});

test("participant logo cannot be enabled without a configured logo", async () => {
  const config = await loadExampleConfig();
  delete config.logoDataUrl;
  config.participantLogoEnabled = true;

  assert.equal(validateRaceConfig(config).valid, false);
});

test("distinct QR logo and legacy illustration settings are validated", async () => {
  const config = await loadExampleConfig();
  delete config.logoDataUrl;
  delete config.participantLogoEnabled;
  delete config.qrLogoDataUrl;
  delete config.illustrationUrl;
  assert.equal(validateRaceConfig(config).valid, true);

  config.qrLogoDataUrl = "data:image/png;base64,iVBORw0KGgo=";
  config.participantLogoEnabled = false;
  config.illustrationUrl = "./assets/fuchsjagd/illustration.png";
  assert.equal(validateRaceConfig(config).valid, true);

  config.illustrationUrl = "https://example.org/illustration.png";
  assert.equal(validateRaceConfig(config).valid, false);
});

test("config rejects SVG, malformed, and oversized logos", async () => {
  const config = await loadExampleConfig();
  config.logoDataUrl = "data:image/svg+xml;base64,PHN2Zz4=";
  assert.equal(validateRaceConfig(config).valid, false);

  config.qrLogoDataUrl = "data:image/svg+xml;base64,PHN2Zz4=";
  delete config.logoDataUrl;
  assert.equal(validateRaceConfig(config).valid, false);

  config.logoDataUrl = `data:image/png;base64,${Buffer.alloc(
    512 * 1024 + 1
  ).toString("base64")}`;
  assert.ok(validateRaceConfig(config).errors.some((error) =>
    error.includes("512 KiB")
  ));
});
