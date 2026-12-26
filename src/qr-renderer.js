import { qrcode } from "../vendor/qrcode.mjs";

export class QrEncodingError extends Error {
  constructor() {
    super("The payload cannot be encoded with the selected error correction level.");
    this.name = "QrEncodingError";
    this.code = "qr-encoding-failed";
  }
}

export function getQrLogoDataUrl(configuration) {
  return configuration?.qrLogoDataUrl || configuration?.logoDataUrl || null;
}

export function createQrMatrix(payload, errorCorrectionLevel = "M") {
  try {
    const qr = qrcode(0, errorCorrectionLevel);
    qr.addData(payload);
    qr.make();

    const matrix = [];
    for (let row = 0; row < qr.getModuleCount(); row += 1) {
      const line = [];
      for (let column = 0; column < qr.getModuleCount(); column += 1) {
        line.push(qr.isDark(row, column));
      }
      matrix.push(line);
    }
    return matrix;
  } catch {
    throw new QrEncodingError();
  }
}

export function createQrRenderPlan(
  payload,
  size = 512,
  { logoDataUrl = null, includeLogo = false } = {},
  logoDimensions = null
) {
  if (includeLogo && (!logoDataUrl || !logoDimensions)) {
    throw new TypeError("A valid logo and its dimensions are required.");
  }

  const quietZone = 4;
  const matrix = createQrMatrix(payload, includeLogo ? "H" : "M");
  const moduleSize = size / (matrix.length + quietZone * 2);
  let logoPlacement = null;

  if (includeLogo) {
    const maxBoxSize = size * 0.25;
    const padding = maxBoxSize * 0.08;
    const maxImageSize = maxBoxSize - padding * 2;
    const imageScale = Math.min(
      maxImageSize / logoDimensions.width,
      maxImageSize / logoDimensions.height
    );
    const imageWidth = logoDimensions.width * imageScale;
    const imageHeight = logoDimensions.height * imageScale;
    const boxWidth = imageWidth + padding * 2;
    const boxHeight = imageHeight + padding * 2;

    logoPlacement = {
      x: (size - boxWidth) / 2,
      y: (size - boxHeight) / 2,
      width: boxWidth,
      height: boxHeight,
      imageX: (size - imageWidth) / 2,
      imageY: (size - imageHeight) / 2,
      imageWidth,
      imageHeight
    };
  }

  return {
    matrix,
    size,
    quietZone,
    moduleSize,
    logoPlacement
  };
}

export function loadQrLogoImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new TypeError("The QR logo could not be decoded."));
    image.src = dataUrl;
  });
}

export async function renderQrToCanvas(
  payload,
  canvas,
  size = 512,
  { logoDataUrl = null, includeLogo = false } = {}
) {
  const logo = includeLogo ? await loadQrLogoImage(logoDataUrl) : null;
  const plan = createQrRenderPlan(
    payload,
    size,
    { logoDataUrl, includeLogo },
    logo && { width: logo.naturalWidth, height: logo.naturalHeight }
  );
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("QR-Vorschau kann in diesem Browser nicht dargestellt werden.");
  }

  canvas.width = size;
  canvas.height = size;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, size, size);
  context.fillStyle = "#000000";

  for (let row = 0; row < plan.matrix.length; row += 1) {
    for (let column = 0; column < plan.matrix.length; column += 1) {
      if (plan.matrix[row][column]) {
        context.fillRect(
          Math.floor((column + plan.quietZone) * plan.moduleSize),
          Math.floor((row + plan.quietZone) * plan.moduleSize),
          Math.ceil(plan.moduleSize),
          Math.ceil(plan.moduleSize)
        );
      }
    }
  }

  if (logo && plan.logoPlacement) {
    const placement = plan.logoPlacement;
    context.fillStyle = "#ffffff";
    context.fillRect(placement.x, placement.y, placement.width, placement.height);
    context.drawImage(
      logo,
      placement.imageX,
      placement.imageY,
      placement.imageWidth,
      placement.imageHeight
    );
  }

  return plan;
}

export async function createPdfLogoImage(dataUrl) {
  const image = await loadQrLogoImage(dataUrl);
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Das Logo kann für den PDF-Export nicht verarbeitet werden.");
  }
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0);

  const jpegUrl = canvas.toDataURL("image/jpeg", 0.95);
  const encoded = jpegUrl.slice(jpegUrl.indexOf(",") + 1);
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return {
    bytes,
    width: image.naturalWidth,
    height: image.naturalHeight
  };
}
