import test from "node:test";
import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { resolvePublicFilePath } from "../scripts/serve.js";

test("all HTML views link to privacy and imprint and disallow indexing", async () => {
  const htmlFiles = ["index.html", "admin.html", "privacy.html", "imprint.html"];

  for (const fileName of htmlFiles) {
    const html = await readFile(new URL(`../${fileName}`, import.meta.url), "utf8");
    assert.match(html, /href="\.\/privacy\.html"/);
    assert.match(html, /href="\.\/imprint\.html"/);
    assert.match(html, /<meta name="robots" content="noindex,nofollow">/);
  }

  const robots = await readFile(new URL("../robots.txt", import.meta.url), "utf8");
  assert.match(robots, /Disallow:\s*\/?/);
  assert.equal(await stat(new URL("../sitemap.xml", import.meta.url)).then(
    () => true,
    () => false
  ), false);
});

test("administration exposes explicit draft controls and conflict actions", async () => {
  const html = await readFile(
    new URL("../admin.html", import.meta.url),
    "utf8"
  );

  assert.match(html, />Entwurf speichern</);
  assert.match(html, />Entwurf laden</);
  assert.match(html, />Änderungen verwerfen</);
  assert.match(html, /id="race-name"/);
  assert.match(html, /id="configuration-conflict"/);
  assert.match(html, /Neu veröffentlichte Konfiguration laden/);
  assert.match(html, /id="qr-race-logo"/);
  assert.match(html, /id="qr-logo-enabled"/);
});

test("administration exposes Phase 2B generation and downloads", async () => {
  const html = await readFile(
    new URL("../admin.html", import.meta.url),
    "utf8"
  );
  assert.match(html, />Schnitzeljagd generieren</);
  assert.match(html, />Gespeicherte Schnitzeljagd laden</);
  assert.match(html, />Abbrechen</);
  assert.match(html, />Neu generieren</);
  assert.match(html, />Konfiguration herunterladen</);
  assert.match(html, />QR-Codes als PDF herunterladen</);
  assert.match(html, /Noch keine Schnitzeljagd generiert/);
  assert.match(html, /id="saved-generation-status"/);
});

test("participant page exposes race controls and accessible notification region", async () => {
  const html = await readFile(
    new URL("../index.html", import.meta.url),
    "utf8"
  );
  assert.match(html, /id="notification"[^>]*role="status"/);
  assert.match(html, /aria-live="polite"/);
  assert.match(html, /id="state-label"/);
  assert.match(html, /id="race-name"/);
  assert.match(html, /id="primary-action"/);
  assert.match(html, /id="completed-count"/);
  assert.match(html, /id="elapsed-duration"/);
  assert.match(html, /id="reset-running"/);
  assert.match(html, /id="reset-completed"/);
  assert.match(html, /id="scanner-dialog"/);
  assert.match(html, /id="reset-dialog"/);
  assert.match(html, /id="progress-bar"[^>]*role="progressbar"/);
  assert.match(html, /id="station-overview"/);
  assert.match(html, /id="station-overview-details"/);
  assert.match(html, /id="scan-history"/);
  assert.match(html, /id="scan-history-details"/);
  assert.match(html, /id="download-result"/);
  assert.match(html, /id="time-limit-countdown"/);
  assert.match(html, /id="update-notice"[^>]*role="status"/);
  assert.match(html, /id="reset-corrupt-session"/);
  assert.doesNotMatch(html, /href="\.\/admin\.html"/);
});

test("participant rendering avoids HTML parsing for untrusted race text", async () => {
  const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
  assert.match(app, /element\.textContent\s*=\s*text/);
  assert.doesNotMatch(app, /\.innerHTML\s*=/);
  assert.doesNotMatch(app, /\.insertAdjacentHTML\s*\(/);
});

test("QR restoration suppresses a competing published-race notice during scan handling", async () => {
  const app = await readFile(new URL("../src/app.js", import.meta.url), "utf8");
  assert.match(
    app,
    /reportRaceMismatch:\s*!hasPayload/
  );
  assert.match(
    app,
    /reportRaceMismatch\s*&&\s*activeSession\s*&&\s*activeSession\.raceId\s*!==\s*config\.raceId/
  );
});

test("race name is a visible editable text input in administration UI", async () => {
  const html = await readFile(
    new URL("../admin.html", import.meta.url),
    "utf8"
  );
  assert.match(
    html,
    /<input id="race-name" name="raceName" type="text" required>/
  );
  assert.doesNotMatch(html, /<(?:dd|span)[^>]*id="race-name"/);
});

test("service worker cache is versioned and waits for an explicit update", async () => {
  const serviceWorker = await readFile(
    new URL("../sw.js", import.meta.url),
    "utf8"
  );
  assert.match(serviceWorker, /schnitzeljagd-shell-v16/);
  assert.match(serviceWorker, /src\/participant-view\.js/);
  assert.match(serviceWorker, /src\/camera-scanner\.js/);
  assert.match(serviceWorker, /src\/status-notification\.js/);
  assert.match(serviceWorker, /src\/participant-notifications\.js/);
  assert.match(serviceWorker, /src\/result-export\.js/);
  assert.match(serviceWorker, /vendor\/jsQR\.js/);
  assert.match(serviceWorker, /ACTIVATE_UPDATE/);
  assert.match(serviceWorker, /event\.waitUntil\(self\.skipWaiting\(\)\)/);
  assert.doesNotMatch(
    serviceWorker.slice(serviceWorker.indexOf('addEventListener("install"'), serviceWorker.indexOf('addEventListener("message"')),
    /skipWaiting/
  );
  assert.match(serviceWorker, /clients\.claim/);
  assert.match(serviceWorker, /ignoreSearch:\s*true/);
  assert.match(serviceWorker, /race\.config\.json/);
  assert.match(serviceWorker, /startsWith\(CACHE_PREFIX\)/);
});

test("the service worker pre-caches every local runtime module", async () => {
  const projectRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));
  const runtimeFiles = new Set();
  const entryFiles = ["index.html", "admin.html"];
  for (const entry of entryFiles) {
    const html = await readFile(resolve(projectRoot, entry), "utf8");
    for (const match of html.matchAll(/<script[^>]+src="([^"]+)"/g)) {
      if (match[1].startsWith("./") && /\.(?:m?js)$/.test(match[1])) {
        runtimeFiles.add(resolve(projectRoot, match[1].slice(2)));
      }
    }
  }

  const pending = [...runtimeFiles];
  while (pending.length > 0) {
    const file = pending.pop();
    const source = await readFile(file, "utf8");
    const imports = [
      ...source.matchAll(/\bfrom\s*["']([^"']+)["']/g),
      ...source.matchAll(/\bimport\s*\(\s*["']([^"']+)["']\s*\)/g)
    ];
    for (const match of imports) {
      if (!match[1].startsWith(".")) {
        continue;
      }
      const importedFile = resolve(dirname(file), match[1]);
      await stat(importedFile);
      if (!runtimeFiles.has(importedFile)) {
        runtimeFiles.add(importedFile);
        pending.push(importedFile);
      }
    }
  }

  const serviceWorker = await readFile(resolve(projectRoot, "sw.js"), "utf8");
  for (const file of runtimeFiles) {
    const urlPath = relative(projectRoot, file).split(sep).join("/");
    assert.ok(
      serviceWorker.includes(`"./${urlPath}"`),
      `Service worker must pre-cache ${urlPath}`
    );
  }
});

test("manifest declares the provided standard and maskable icons", async () => {
  const manifest = JSON.parse(await readFile(
    new URL("../manifest.webmanifest", import.meta.url),
    "utf8"
  ));
  assert.equal(manifest.start_url, "./index.html");
  assert.equal(manifest.scope, "./");
  const sources = manifest.icons.map((icon) => icon.src);

  assert.deepEqual(sources, [
    "./assets/fuchsjagd/icon-192.png",
    "./assets/fuchsjagd/icon-512.png",
    "./assets/fuchsjagd/icon-maskable-512.png"
  ]);
  assert.deepEqual(
    manifest.icons.map(({ sizes, purpose }) => ({ sizes, purpose })),
    [
      { sizes: "192x192", purpose: "any" },
      { sizes: "512x512", purpose: "any" },
      { sizes: "512x512", purpose: "maskable" }
    ]
  );

  for (const icon of manifest.icons) {
    const bytes = await readFile(
      new URL(`../${icon.src.replace("./", "")}`, import.meta.url)
    );
    assert.equal(bytes.toString("ascii", 1, 4), "PNG");
    assert.equal(bytes.readUInt32BE(16), Number.parseInt(icon.sizes, 10));
    assert.equal(bytes.readUInt32BE(20), Number.parseInt(icon.sizes, 10));
  }
});

test("race schema describes optional QR logo and bundled illustration fields", async () => {
  const schema = JSON.parse(await readFile(
    new URL("../schema/race.config.schema.json", import.meta.url),
    "utf8"
  ));
  assert.equal(schema.additionalProperties, false);
  assert.ok(schema.properties.qrLogoDataUrl);
  assert.equal(
    schema.properties.illustrationUrl.const,
    "./assets/fuchsjagd/illustration.png"
  );
});

test("Fuchsjagd graphics exist and are included in the offline shell", async () => {
  const serviceWorker = await readFile(
    new URL("../sw.js", import.meta.url),
    "utf8"
  );
  const assets = [
    "icon-192.png",
    "icon-512.png",
    "icon-maskable-512.png",
    "race-logo.png",
    "race-logo.webp",
    "qr-logo.png",
    "illustration.png"
  ];

  for (const asset of assets) {
    const path = `./assets/fuchsjagd/${asset}`;
    assert.ok(serviceWorker.includes(`"${path}"`), `${path} must be precached`);
    await stat(new URL(`../${path.slice(2)}`, import.meta.url));
  }
});

test("public server path rejects traversal and sibling-prefix paths", () => {
  const root = resolve("C:\\workspace\\scavenger");

  assert.equal(resolvePublicFilePath(root, "/../secret.txt"), null);
  assert.equal(resolvePublicFilePath(root, "/..\\secret.txt"), null);
  assert.equal(
    resolvePublicFilePath(root, "/..\\..\\scavenger-other\\secret.txt"),
    null
  );
  assert.equal(
    resolvePublicFilePath(root, "/privacy.html"),
    resolve(root, "privacy.html")
  );
});
