import {
  createPdfLogoImage,
  createQrRenderPlan,
  getQrLogoDataUrl
} from "./qr-renderer.js";

function pdfText(value) {
  const replacements = {
    ä: "\\344",
    ö: "\\366",
    ü: "\\374",
    Ä: "\\304",
    Ö: "\\326",
    Ü: "\\334",
    ß: "\\337",
    "–": "\\226",
    "—": "\\227"
  };
  let result = "";
  for (const character of String(value)) {
    if (Object.prototype.hasOwnProperty.call(replacements, character)) {
      result += replacements[character];
    } else if (/[\x20-\x7e]/.test(character)) {
      result += character === "(" || character === ")" || character === "\\"
        ? `\\${character}`
        : character;
    } else {
      result += "?";
    }
  }
  return `(${result})`;
}

const HELVETICA_WIDTHS = {
  " ": 278, "!": 278, '"': 355, "#": 556, "$": 556, "%": 889,
  "&": 667, "'": 191, "(": 333, ")": 333, "*": 389, "+": 584,
  ",": 278, "-": 333, ".": 278, "/": 278,
  "0": 556, "1": 556, "2": 556, "3": 556, "4": 556,
  "5": 556, "6": 556, "7": 556, "8": 556, "9": 556,
  ":": 278, ";": 278, "<": 584, "=": 584, ">": 584, "?": 556,
  "@": 1015, A: 667, B: 667, C: 722, D: 722, E: 667, F: 611,
  G: 778, H: 722, I: 278, J: 500, K: 667, L: 556, M: 833,
  N: 722, O: 778, P: 667, Q: 778, R: 722, S: 667, T: 611,
  U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611,
  "[": 278, "\\": 278, "]": 278, "^": 469, _: 556, "`": 333,
  a: 556, b: 556, c: 500, d: 556, e: 556, f: 278, g: 556,
  h: 556, i: 222, j: 222, k: 500, l: 222, m: 833, n: 556,
  o: 556, p: 556, q: 556, r: 333, s: 500, t: 278, u: 556,
  v: 500, w: 722, x: 500, y: 500, z: 500, "{": 334, "|": 260,
  "}": 334, "~": 584,
  ä: 556, ö: 611, ü: 556, Ä: 667, Ö: 778, Ü: 722, ß: 611,
  "–": 556, "—": 1000
};

function pdfTextWidth(value, fontSize) {
  const units = [...String(value)].reduce(
    (total, character) => total + (HELVETICA_WIDTHS[character] ?? HELVETICA_WIDTHS["?"]),
    0
  );
  return units * fontSize / 1000;
}

function pdfObject(objectNumber, content) {
  return `${objectNumber} 0 obj\n${content}\nendobj\n`;
}

export async function createQrPdf(snapshot) {
  if (!snapshot?.config?.stations || !snapshot?.qrArtifacts) {
    throw new TypeError("Keine generierte Schnitzeljagd vorhanden.");
  }

  const includeLogo = snapshot.sourceDraft?.qrLogoEnabled === true;
  const logoDataUrl = includeLogo
    ? getQrLogoDataUrl(snapshot.sourceDraft)
    : null;
  const logoImage = includeLogo
    ? await createPdfLogoImage(logoDataUrl)
    : null;
  const objects = [];
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";

  const pageObjectNumbers = [];
  const contentObjectNumbers = [];
  let nextObjectNumber = 4;

  snapshot.qrArtifacts.forEach((artifact) => {
    pageObjectNumbers.push(nextObjectNumber);
    contentObjectNumbers.push(nextObjectNumber + 1);
    nextObjectNumber += 2;
  });
  const logoObjectNumber = logoImage ? nextObjectNumber : null;
  if (logoImage) {
    nextObjectNumber += 1;
  }

  objects[2] =
    `<< /Type /Pages /Kids [${pageObjectNumbers.map((number) => `${number} 0 R`).join(" ")}] /Count ${pageObjectNumbers.length} >>`;

  snapshot.qrArtifacts.forEach((artifact, index) => {
    const pageObjectNumber = pageObjectNumbers[index];
    const contentObjectNumber = contentObjectNumbers[index];
    const qrSize = 360;
    const originX = 117.5;
    const originY = 300;
    const plan = createQrRenderPlan(
      artifact.payload,
      qrSize,
      { logoDataUrl, includeLogo },
      logoImage && { width: logoImage.width, height: logoImage.height }
    );
    const rectangles = [];

    for (let row = 0; row < plan.matrix.length; row += 1) {
      for (let column = 0; column < plan.matrix[row].length; column += 1) {
        if (plan.matrix[row][column]) {
          const x = originX + (column + plan.quietZone) * plan.moduleSize;
          const y = originY +
            (plan.matrix.length - row - 1 + plan.quietZone) * plan.moduleSize;
          rectangles.push(
            `${x.toFixed(2)} ${y.toFixed(2)} ${plan.moduleSize.toFixed(2)} ${plan.moduleSize.toFixed(2)} re f`
          );
        }
      }
    }

    let logoCommands = "";
    if (plan.logoPlacement) {
      const placement = plan.logoPlacement;
      const boxX = originX + placement.x;
      const boxY = originY + qrSize - placement.y - placement.height;
      const imageX = originX + placement.imageX;
      const imageY = originY + qrSize - placement.imageY - placement.imageHeight;
      logoCommands =
        `1 g\n${boxX.toFixed(2)} ${boxY.toFixed(2)} ${placement.width.toFixed(2)} ${placement.height.toFixed(2)} re f\n` +
        `q\n${placement.imageWidth.toFixed(2)} 0 0 ${placement.imageHeight.toFixed(2)} ${imageX.toFixed(2)} ${imageY.toFixed(2)} cm\n/Logo Do\nQ\n0 g\n`;
    }

    const title = `${snapshot.config.name} – ${artifact.station.name}`;
    const titleX = (595 - pdfTextWidth(title, 18)) / 2;
    const stationLine = artifact.station.kind === "start"
      ? "START - QR-Code scannen"
      : artifact.station.kind === "finish"
        ? "FINISH - QR-Code scannen"
        : `Station ${artifact.station.number} - QR-Code scannen`;
    const stream =
      "q\n" +
      "0.2 w\n" +
      "0 g\n" +
      "BT\n/F1 18 Tf\n" + `${titleX.toFixed(2)} 790 Td\n` + `${pdfText(title)} Tj\n` +
      "ET\n" +
      "BT\n/F1 12 Tf\n50 85 Td\n" + `${pdfText(stationLine)} Tj\n` +
      "ET\n" +
      "0 g\n" +
      rectangles.join("\n") +
      "\n" +
      logoCommands +
      "\nQ";
    const streamBytes = new TextEncoder().encode(stream);

    objects[pageObjectNumber] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >>${logoObjectNumber ? ` /XObject << /Logo ${logoObjectNumber} 0 R >>` : ""} >> /Contents ${contentObjectNumber} 0 R >>`;
    objects[contentObjectNumber] =
      `<< /Length ${streamBytes.length} >>\nstream\n${stream}\nendstream`;
  });

  if (logoImage) {
    let hex = "";
    for (const byte of logoImage.bytes) {
      hex += byte.toString(16).padStart(2, "0");
    }
    objects[logoObjectNumber] =
      `<< /Type /XObject /Subtype /Image /Width ${logoImage.width} /Height ${logoImage.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] /Length ${hex.length + 1} >>\nstream\n${hex}>\nendstream`;
  }

  let pdf = "%PDF-1.4\n";
  const offsets = [0];

  for (let objectNumber = 1; objectNumber < objects.length; objectNumber += 1) {
    offsets[objectNumber] = pdf.length;
    pdf += pdfObject(objectNumber, objects[objectNumber]);
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length}\n`;
  pdf += "0000000000 65535 f \n";
  for (let objectNumber = 1; objectNumber < objects.length; objectNumber += 1) {
    pdf += `${String(offsets[objectNumber]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\n`;
  pdf += `startxref\n${xrefOffset}\n%%EOF`;

  return new Blob([pdf], { type: "application/pdf" });
}

export async function downloadQrPdf(snapshot) {
  const blob = await createQrPdf(snapshot);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "schnitzeljagd-qr-codes.pdf";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
