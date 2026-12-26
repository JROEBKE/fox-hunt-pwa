export const MAX_HUNT_LOGO_BYTES = 512 * 1024;
export const HUNT_LOGO_MIME_TYPES = Object.freeze([
  "image/png",
  "image/jpeg",
  "image/webp"
]);

const DATA_URL_PATTERN =
  /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/;

function hasExpectedSignature(mimeType, bytes) {
  if (mimeType === "image/png") {
    return [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
      .every((byte, index) => bytes[index] === byte);
  }
  if (mimeType === "image/jpeg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  return bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
}

export function validateHuntLogoDataUrl(dataUrl) {
  if (typeof dataUrl !== "string") {
    return { valid: false, code: "invalid-data" };
  }
  const match = DATA_URL_PATTERN.exec(dataUrl);
  if (!match || match[2].length % 4 !== 0) {
    return { valid: false, code: "invalid-data" };
  }

  let binary;
  try {
    binary = atob(match[2]);
    if (btoa(binary) !== match[2]) {
      return { valid: false, code: "invalid-data" };
    }
  } catch {
    return { valid: false, code: "invalid-data" };
  }
  if (binary.length === 0 || binary.length > MAX_HUNT_LOGO_BYTES) {
    return {
      valid: false,
      code: binary.length === 0 ? "invalid-data" : "too-large"
    };
  }

  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  if (!hasExpectedSignature(match[1], bytes)) {
    return { valid: false, code: "invalid-data" };
  }
  return { valid: true, code: null };
}

export function readHuntLogoFile(file) {
  if (!file || !HUNT_LOGO_MIME_TYPES.includes(file.type)) {
    return Promise.reject(new Error("unsupported-type"));
  }
  if (file.size > MAX_HUNT_LOGO_BYTES) {
    return Promise.reject(new Error("too-large"));
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      const result = validateHuntLogoDataUrl(reader.result);
      if (!result.valid) {
        reject(new Error(result.code));
        return;
      }
      const image = new Image();
      image.addEventListener("load", () => resolve(reader.result), { once: true });
      image.addEventListener("error", () => reject(new Error("invalid-data")), {
        once: true
      });
      image.src = reader.result;
    }, { once: true });
    reader.addEventListener("error", () => reject(new Error("read-failed")), {
      once: true
    });
    reader.readAsDataURL(file);
  });
}
