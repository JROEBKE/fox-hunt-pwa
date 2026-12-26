import test from "node:test";
import assert from "node:assert/strict";

import {
  MAX_HUNT_LOGO_BYTES,
  validateHuntLogoDataUrl
} from "../src/race-logo.js";

const pngSignature = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a
]);
const pngDataUrl = `data:image/png;base64,${Buffer.from(pngSignature).toString("base64")}`;

test("logo validator accepts supported raster signatures", () => {
  assert.deepEqual(validateHuntLogoDataUrl(pngDataUrl), {
    valid: true,
    code: null
  });

  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x00]).toString("base64");
  assert.equal(
    validateHuntLogoDataUrl(`data:image/jpeg;base64,${jpeg}`).valid,
    true
  );
  const webpBytes = Buffer.alloc(12);
  webpBytes.write("RIFF", 0, "ascii");
  webpBytes.write("WEBP", 8, "ascii");
  assert.equal(
    validateHuntLogoDataUrl(
      `data:image/webp;base64,${webpBytes.toString("base64")}`
    ).valid,
    true
  );
});

test("logo validator rejects unsupported types, malformed data, and signature mismatch", () => {
  assert.equal(
    validateHuntLogoDataUrl("data:image/svg+xml;base64,PHN2Zz4=").valid,
    false
  );
  assert.equal(
    validateHuntLogoDataUrl("data:image/png;base64,not base64").valid,
    false
  );
  assert.equal(
    validateHuntLogoDataUrl("data:image/jpeg;base64,aVBORw0KGgo=").valid,
    false
  );
});

test("logo validator enforces the 512 KiB binary limit", () => {
  const image = Buffer.alloc(MAX_HUNT_LOGO_BYTES + 1);
  Buffer.from(pngSignature).copy(image);
  const result = validateHuntLogoDataUrl(
    `data:image/png;base64,${image.toString("base64")}`
  );

  assert.deepEqual(result, { valid: false, code: "too-large" });
});
