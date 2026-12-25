import { test as base, expect } from "@playwright/test";

export async function createCleanContext(browser, serviceWorkers = "block") {
  const context = await browser.newContext({
    serviceWorkers,
    storageState: { cookies: [], origins: [] }
  });
  await context.addInitScript(async () => {
    if (location.origin !== "http://127.0.0.1:4173") {
      return;
    }
    if (sessionStorage.getItem("__playwright_storage_isolated")) {
      return;
    }
    localStorage.clear();
    await new Promise((resolve) => {
      const request = indexedDB.deleteDatabase("schnitzeljagd-participant");
      request.onsuccess = resolve;
      request.onerror = resolve;
      request.onblocked = resolve;
    });
    sessionStorage.setItem("__playwright_storage_isolated", "true");
  });
  return context;
}

export const test = base.extend({
  isolatedPage: async ({ browser }, use) => {
    const context = await createCleanContext(browser);
    await use(await context.newPage());
    await context.close();
  },
  offlinePage: async ({ browser }, use) => {
    const context = await createCleanContext(browser, "allow");
    await use(await context.newPage());
    await context.close();
  }
});

test.beforeAll(async ({ browser }) => {
  console.log(`Playwright browser: ${browser.browserType().name()} ${browser.version()}`);
});

export { expect };
