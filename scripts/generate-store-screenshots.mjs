import { chromium } from "@playwright/test";
import { mkdir, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const extensionPath = resolve("dist");
const outDir = resolve("chrome-store/assets/screenshots");
await mkdir(outDir, { recursive: true });

const userDataDir = await mkdtemp(join(tmpdir(), "pagebrine-shots-"));
const context = await chromium.launchPersistentContext(userDataDir, {
  headless: false,
  viewport: { width: 1280, height: 800 },
  args: ["--no-sandbox", `--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`]
});

try {
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent("serviceworker", { timeout: 10000 });
  const extensionId = new URL(worker.url()).host;
  const base = `chrome-extension://${extensionId}`;
  await seedScreenshotProfile(`${base}/library.html`);
  await screenshot(`${base}/popup.html`, "01-popup-1280x800.png");
  await screenshot(`${base}/library.html`, "02-library-1280x800.png");
  await screenshot(`${base}/library.html?capture=2026-05-12T16-18-00Z_research`, "03-detail-1280x800.png");
  await screenshot(`${base}/library.html?compare=${encodeURIComponent("https://example.org/research-note")}`, "04-compare-1280x800.png");
  await screenshot(`${base}/settings.html`, "05-settings-1280x800.png");
} finally {
  await context.close();
}

async function seedScreenshotProfile(url) {
  const page = await context.newPage();
  await page.goto(url);
  await page.evaluate((index) => chrome.storage.local.set({ "pagebrine-index-cache": index }), screenshotIndex());
  await page.close();
}

function screenshotIndex() {
  const updatedAt = "2026-05-15T02:42:00.000Z";
  return {
    documents: [
      doc("2026-05-13T10-42-00Z_research", "2026-05-13T10:42:00.000Z", "https://example.org/research-note", "Research Note", "example.org", "A saved research note with locally captured text, metadata, and screenshot references.", ["research"], ["q2-reading"], true),
      doc("2026-05-12T16-18-00Z_research", "2026-05-12T16:18:00.000Z", "https://example.org/research-note", "Research Note", "example.org", "Earlier wording from the same saved research note for version comparison.", ["research"], ["q2-reading"], false),
      doc("2026-05-10T09-05-00Z_research", "2026-05-10T09:05:00.000Z", "https://example.org/research-note", "Research Note", "example.org", "Original research note draft with shorter local archive notes.", ["research"], ["q2-reading"], false),
      doc("2026-05-12T11-03-00Z_reference", "2026-05-12T11:03:00.000Z", "https://docs.example.net/local-first", "Local-first Storage Guide", "docs.example.net", "Reference material about keeping archive data on the user's own device.", ["docs"], ["product-research"], false)
    ],
    collections: [
      { id: "q2-reading", name: "Q2 Reading", createdAt: updatedAt },
      { id: "product-research", name: "Product Research", createdAt: updatedAt }
    ],
    savedSearches: [],
    updatedAt
  };
}

function doc(captureId, capturedAt, url, title, domain, text, tags, collectionIds, favorite) {
  return {
    captureId,
    capturedAt,
    url,
    normalizedUrl: url,
    canonicalUrl: url,
    domain,
    title,
    text,
    snippet: text,
    tags,
    notes: "",
    collectionIds,
    favorite,
    status: "complete",
    screenshotPath: `captures/${domain}/2026/05/${captureId}/screenshot.png`,
    folderPath: `captures/${domain}/2026/05/${captureId}`,
    warnings: []
  };
}

async function screenshot(url, filename) {
  const page = await context.newPage();
  await page.goto(url);
  await page.waitForLoadState("networkidle");
  await page.addStyleTag({
    content: `
      html, body {
        scrollbar-width: none !important;
      }
      *::-webkit-scrollbar {
        display: none !important;
      }
    `
  });
  if (filename.startsWith("01-popup")) {
    await page.addStyleTag({
      content: `
        body.popup-shell {
          width: 100vw !important;
          min-height: 100vh !important;
          display: grid !important;
          place-items: center !important;
          background: var(--canvas) !important;
        }
        .popup-card {
          width: 440px !important;
        }
      `
    });
  }
  await page.screenshot({ path: join(outDir, filename), fullPage: false });
  await page.close();
}
