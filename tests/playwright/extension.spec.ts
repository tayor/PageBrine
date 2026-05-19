import { test, expect, chromium } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { sampleIndex } from "../../src/shared/sampleData";

test("loads the packaged extension pages in Chrome", async () => {
  const extensionPath = resolve("dist");
  const userDataDir = mkdtempSync(join(tmpdir(), "pagebrine-e2e-"));
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: false,
    args: ["--no-sandbox", `--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`]
  });
  try {
    let [worker] = context.serviceWorkers();
    if (!worker) worker = await context.waitForEvent("serviceworker", { timeout: 10000 });
    const extensionId = new URL(worker.url()).host;
    const library = await context.newPage();
    await library.goto(`chrome-extension://${extensionId}/library.html`);
    await expect(library.getByRole("heading", { name: "PageBrine" }).first()).toBeVisible();
    await expect(library.locator("#archiveSearch")).toBeVisible();
    await expect(library.locator("#captureList")).toBeVisible();

    const settings = await context.newPage();
    await settings.goto(`chrome-extension://${extensionId}/settings.html`);
    await expect(settings.getByRole("heading", { name: "Settings" })).toBeVisible();
    await expect(settings.locator("#sessionPassphrase")).toBeVisible();
    await expect(settings.locator("#encryptionMode")).toBeVisible();
  } finally {
    await context.close();
  }
});

test("sidebar tabs leave saved capture routes", async () => {
  const extensionPath = resolve("dist");
  const userDataDir = mkdtempSync(join(tmpdir(), "pagebrine-e2e-"));
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: false,
    args: ["--no-sandbox", `--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`]
  });
  try {
    let [worker] = context.serviceWorkers();
    if (!worker) worker = await context.waitForEvent("serviceworker", { timeout: 10000 });
    const extensionId = new URL(worker.url()).host;
    const index = sampleIndex();
    const favoriteCapture = index.documents.find((doc) => doc.favorite) || index.documents[0];

    await worker.evaluate(
      async (seedIndex) => {
        await chrome.storage.local.set({ "pagebrine-index-cache": seedIndex });
      },
      index
    );

    const library = await context.newPage();
    await library.goto(`chrome-extension://${extensionId}/library.html?capture=${encodeURIComponent(favoriteCapture.captureId)}`);
    await expect(library.locator("#detailView")).toBeVisible();

    await library.getByRole("button", { name: /Favorites/ }).click();
    await expect(library).toHaveURL(new RegExp(`chrome-extension://${extensionId}/library\\.html$`));
    await expect(library.locator("#libraryView")).toBeVisible();
    await expect(library.locator("#detailView")).toBeHidden();
    await expect(library.locator("#resultCount")).toHaveText("1 favorite");

    await library.goto(`chrome-extension://${extensionId}/library.html?capture=${encodeURIComponent(favoriteCapture.captureId)}`);
    await library.getByRole("button", { name: /All pages/ }).click();
    await expect(library).toHaveURL(new RegExp(`chrome-extension://${extensionId}/library\\.html$`));
    await expect(library.locator("#libraryView")).toBeVisible();
    await expect(library.locator("#detailView")).toBeHidden();
    await expect(library.locator("#resultCount")).toHaveText(`${index.documents.length} captures`);
  } finally {
    await context.close();
  }
});

test("detail page links to compare versions without horizontal overflow", async () => {
  const extensionPath = resolve("dist");
  const userDataDir = mkdtempSync(join(tmpdir(), "pagebrine-e2e-"));
  const context = await chromium.launchPersistentContext(userDataDir, {
    headless: false,
    viewport: { width: 1280, height: 800 },
    args: ["--no-sandbox", `--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`]
  });
  try {
    let [worker] = context.serviceWorkers();
    if (!worker) worker = await context.waitForEvent("serviceworker", { timeout: 10000 });
    const extensionId = new URL(worker.url()).host;
    const index = sampleIndex();
    const thirdVersion = {
      ...index.documents[1],
      captureId: "2026-05-10T10-42-00Z_openai",
      capturedAt: "2026-05-10T10:42:00.000Z",
      text: "Oldest GPT-4o note with substantially different wording.",
      snippet: "Oldest GPT-4o note with substantially different wording."
    };
    index.documents = [...index.documents, thirdVersion].sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
    const multiVersionCapture = index.documents.find((doc) => doc.normalizedUrl === "https://openai.com/index/gpt-4o") || index.documents[0];
    const singleVersionCapture = index.documents.find((doc) => doc.normalizedUrl === "https://github.com/pricing") || index.documents[index.documents.length - 1];

    await worker.evaluate(
      async (seedIndex) => {
        await chrome.storage.local.set({ "pagebrine-index-cache": seedIndex });
      },
      index
    );

    const library = await context.newPage();
    await library.goto(`chrome-extension://${extensionId}/library.html?capture=${encodeURIComponent(multiVersionCapture.captureId)}`);
    await expect(library.getByRole("button", { name: "Compare versions" })).toBeVisible();
    await library.getByRole("button", { name: "Compare versions" }).click();
    await expect(library).toHaveURL(/library\.html\?compare=/);
    await expect(library.getByRole("heading", { name: "Compare Versions" })).toBeVisible();
    await expect(library.getByRole("heading", { name: "Version history" })).toBeVisible();
    await expect(library.getByRole("heading", { name: "Text diff" })).toBeVisible();
    await expect(library.getByRole("heading", { name: "Change summary" })).toBeVisible();
    await expect(library.locator(".version-item")).toHaveCount(3);

    await library.locator(`[aria-label="Use ${thirdVersion.captureId} as version B"]`).click();
    await expect(library).toHaveURL(new RegExp(`b=${encodeURIComponent(thirdVersion.captureId)}`));
    await expect(library.locator(".compare-card").nth(1)).toContainText("B 5/10/2026");
    await expect(library.locator(".compare-card").nth(1)).toContainText("Introducing GPT");

    const hasHorizontalOverflow = await library.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(hasHorizontalOverflow).toBe(false);

    await library.goto(`chrome-extension://${extensionId}/library.html?capture=${encodeURIComponent(singleVersionCapture.captureId)}`);
    await expect(library.getByRole("button", { name: "Compare versions" })).toHaveCount(0);
  } finally {
    await context.close();
  }
});
