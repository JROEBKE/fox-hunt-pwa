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
    ß: "\\337"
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
    const raceLine = `Race-ID: ${snapshot.config.raceId}`;
    const payloadLine = artifact.payload;
    const stationLine = artifact.station.kind === "start"
      ? "START - QR-Code scannen"
      : artifact.station.kind === "finish"
        ? "FINISH - QR-Code scannen"
        : `Station ${artifact.station.number} - QR-Code scannen`;
    const stream =
      "q\n" +
      "0.2 w\n" +
      "0 g\n" +
      "BT\n/F1 18 Tf\n50 790 Td\n" + `${pdfText(title)} Tj\n` +
      "ET\n" +
      "BT\n/F1 10 Tf\n50 760 Td\n" + `${pdfText(raceLine)} Tj\n` +
      "ET\n" +
      "BT\n/F1 8 Tf\n50 744 Td\n" + `${pdfText(payloadLine)} Tj\n` +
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
