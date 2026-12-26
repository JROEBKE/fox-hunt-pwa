export const testHuntConfig = {
  schemaVersion: "1.0",
  raceId: "browser-race-0001",
  name: "Browser-Test-Schnitzeljagd",
  isSample: false,
  maxDurationMinutes: null,
  stations: [
    {
      id: "start_browser_001",
      kind: "start",
      number: 0,
      name: "Start",
      description: "Hier beginnt der Browser-Test.",
      secretCommitment: "5e601ab8fd52530a0d2510d29d66ae03e2228ddc3544ff8cb069bbae054c7a2e"
    },
    {
      id: "station_browser_001",
      kind: "station",
      number: 1,
      name: "Station 1",
      description: "Die erste Teststation.",
      secretCommitment: "dc17e7bde7609c72dcf1678803a249ea3634d314966cee44908eb0a645fdce24"
    },
    {
      id: "station_browser_002",
      kind: "station",
      number: 2,
      name: "Station 2",
      description: "Die zweite Teststation.",
      secretCommitment: "fec4fd5cf59c76f4d71248ec2e92d40010c987df0db5b3224ccc0fcd47002bfe"
    },
    {
      id: "finish_browser_001",
      kind: "finish",
      number: 3,
      name: "Ziel",
      description: "Hier endet der Browser-Test.",
      secretCommitment: "68e72397f83eda5759d92f1589cee5f333682e7a6a0a70ca57f1326f90444319"
    }
  ]
};

export const testSecrets = {
  start: "test-start-secret-001",
  station1: "test-station-secret-001",
  station2: "test-station-secret-002",
  finish: "test-finish-secret-001"
};

export function createTestQrUrl(page, station, secret) {
  const baseUrl = page.url().startsWith("http")
    ? page.url()
    : "http://127.0.0.1:4173/";
  const url = new URL("/index.html", baseUrl);
  url.searchParams.set("v", "1");
  url.searchParams.set("race", testHuntConfig.raceId);
  url.searchParams.set("station", station.id);
  url.hash = `secret=${encodeURIComponent(secret)}`;
  return url.href;
}

export async function useTestHuntConfig(page, getConfig = () => testHuntConfig) {
  page.on("pageerror", (error) => console.error("Browser page error:", error));
  await page.route("**/race.config.json", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(getConfig())
    });
  });
}

export async function injectTestHuntConfig(page, config = testHuntConfig) {
  await page.addInitScript((fixture) => {
    const fetchImpl = window.fetch.bind(window);
    window.fetch = (input, options) => {
      const requestUrl = typeof input === "string" ? input : input.url;
      if (new URL(requestUrl, location.href).pathname.endsWith("/race.config.json")) {
        return Promise.resolve(new Response(JSON.stringify(fixture), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        }));
      }
      return fetchImpl(input, options);
    };
  }, config);
}
