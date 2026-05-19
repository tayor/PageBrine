import { buildCapturePayload, encryptCapturePayload, writeCapture, writeCaptureToDownloads } from "./shared/archive";
import { getArchiveHandle, verifyPermission } from "./shared/folderHandleStore";
import { getSessionPassphrase } from "./shared/sessionPassphrase";
import { loadSettings } from "./shared/settings";
import type { AssetReference, CaptureResponse, ExtractedPagePayload, OcrResult } from "./shared/types";

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel?.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => undefined);
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command === "open-archive") {
    await chrome.tabs.create({ url: chrome.runtime.getURL("library.html") });
    return;
  }
  if (command === "save-current-page") {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id && tab.windowId) await captureActiveTab(tab.id, tab.windowId);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "capture-current-tab") {
    captureActiveTab(message.tabId, message.windowId).then(sendResponse);
    return true;
  }
  if (message?.type === "open-library") {
    chrome.tabs.create({ url: chrome.runtime.getURL("library.html") }).then(() => sendResponse({ ok: true })).catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "Unable to open archive." }));
    return true;
  }
  if (message?.type === "open-settings") {
    chrome.tabs.create({ url: chrome.runtime.getURL("settings.html") }).then(() => sendResponse({ ok: true })).catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "Unable to open settings." }));
    return true;
  }
  return undefined;
});

async function captureActiveTab(tabId: number, windowId: number): Promise<CaptureResponse> {
  try {
    const handle = await getArchiveHandle();
    const permission = handle ? await verifyPermission(handle) : "denied";

    const page = await extractPage(tabId);
    const settings = await loadSettings();
    const screenshot = await captureScreenshot(tabId, windowId, settings.screenshotMode, page.viewport.height, page.viewport.scrollHeight || page.viewport.height);
    if (settings.assetCapture !== "ask-per-origin") stripEmbeddedAssets(page.assets);
    let payload = await buildCapturePayload({ page, screenshotDataUrl: screenshot.dataUrl, screenshotMode: settings.screenshotMode });
    payload.screenshotDataUrl = screenshot.dataUrl;
    payload.thumbnailDataUrl = screenshot.dataUrl;
    payload.metadata.captureWarnings.push(...screenshot.warnings);
    payload.metadata.captureStatus = screenshot.warnings.length ? "partial" : payload.metadata.captureStatus;
    if (settings.ocrMode === "local-when-available") {
      payload.metadata.ocr = await runLocalOcr(screenshot.dataUrl, page.visibleText);
      if (payload.metadata.ocr.warning) payload.metadata.captureWarnings.push(payload.metadata.ocr.warning);
    }
    if (settings.encryption.enabled) {
      const passphrase = await getSessionPassphrase();
      if (!passphrase) return { ok: false, error: "Encrypted archive mode needs a session passphrase set in PageBrine settings." };
      payload = await encryptCapturePayload(payload, passphrase);
    }
    const doc = handle && permission === "granted" ? await writeCapture(handle, payload) : await writeCaptureToDownloads(payload);
    return { ok: true, captureId: doc.captureId, metadata: payload.metadata, warnings: payload.metadata.captureWarnings };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Capture failed.";
    return { ok: false, error: explainRestrictedPage(message), warnings: [message] };
  }
}

function stripEmbeddedAssets(assets: AssetReference[]): void {
  for (const asset of assets) {
    if (asset.embeddedDataUrl) {
      delete asset.embeddedDataUrl;
      asset.status = "referenced";
      asset.localPath = undefined;
      asset.reason = "Loaded asset saving is disabled in settings.";
    }
  }
}

async function runLocalOcr(screenshotDataUrl: string, visibleText: string): Promise<OcrResult> {
  if (visibleText.trim().length > 80) return { status: "not-needed", text: "" };
  if (!("TextDetector" in globalThis)) {
    return { status: "unavailable", text: "", warning: "Local OCR API is not available in this browser." };
  }
  try {
    const detector = new TextDetector();
    const blob = await (await fetch(screenshotDataUrl)).blob();
    const detected = await detector.detect(blob);
    const text = detected.map((item) => item.rawValue).filter(Boolean).join("\n").trim();
    return text ? { status: "available", text } : { status: "unavailable", text: "", warning: "Local OCR found no screenshot text." };
  } catch (error) {
    return { status: "failed", text: "", warning: `Local OCR failed. ${error instanceof Error ? error.message : ""}`.trim() };
  }
}

async function captureScreenshot(
  tabId: number,
  windowId: number,
  mode: "visible" | "full-page-beta",
  viewportHeight: number,
  scrollHeight: number
): Promise<{ dataUrl: string; warnings: string[] }> {
  const visible = await chrome.tabs.captureVisibleTab(windowId, { format: "png" });
  if (mode !== "full-page-beta") return { dataUrl: visible, warnings: [] };
  let originalScroll: { x: number; y: number } | undefined;
  try {
    const maxSteps = 6;
    const step = Math.max(1, viewportHeight);
    const [{ result: startPosition }] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => ({ x: window.scrollX, y: window.scrollY })
    });
    originalScroll = startPosition;
    const positions = fullPagePositions(scrollHeight, step, maxSteps);
    const captures: Array<{ dataUrl: string; y: number }> = [];
    for (const y of positions) {
      await chrome.scripting.executeScript({ target: { tabId }, func: (scrollY) => window.scrollTo(0, scrollY), args: [y] });
      await sleep(180);
      const [{ result: actualY }] = await chrome.scripting.executeScript({ target: { tabId }, func: () => window.scrollY });
      captures.push({ dataUrl: await chrome.tabs.captureVisibleTab(windowId, { format: "png" }), y: Math.round(actualY ?? y) });
    }
    const stitched = await stitchScreenshots(captures, Math.min(scrollHeight, Math.max(...captures.map((capture) => capture.y + step))), viewportHeight);
    const maxScroll = Math.max(0, scrollHeight - step);
    const warnings = positions[positions.length - 1] < maxScroll ? ["Full-page screenshot beta reached the page height limit; capture is partial."] : [];
    return { dataUrl: stitched, warnings };
  } catch (error) {
    return {
      dataUrl: visible,
      warnings: [`Full-page screenshot beta failed; saved visible viewport instead. ${error instanceof Error ? error.message : ""}`.trim()]
    };
  } finally {
    if (originalScroll) {
      await chrome.scripting.executeScript({
        target: { tabId },
        func: (position) => window.scrollTo(position.x, position.y),
        args: [originalScroll]
      }).catch(() => undefined);
    }
  }
}

function fullPagePositions(scrollHeight: number, viewportHeight: number, maxSteps: number): number[] {
  const maxScroll = Math.max(0, scrollHeight - viewportHeight);
  const positions: number[] = [];
  for (let y = 0; y < maxScroll && positions.length < maxSteps; y += viewportHeight) positions.push(y);
  if (positions.length < maxSteps && positions[positions.length - 1] !== maxScroll) positions.push(maxScroll);
  return positions.length ? positions : [0];
}

async function stitchScreenshots(captures: Array<{ dataUrl: string; y: number }>, targetHeight: number, viewportHeight: number): Promise<string> {
  const bitmaps = await Promise.all(captures.map(async (capture) => ({ bitmap: await createImageBitmap(await (await fetch(capture.dataUrl)).blob()), y: capture.y })));
  const width = bitmaps[0]?.bitmap.width || 1;
  const scale = viewportHeight > 0 && bitmaps[0]?.bitmap.height ? bitmaps[0].bitmap.height / viewportHeight : 1;
  const height = Math.max(1, Math.min(Math.ceil(targetHeight * scale), Math.round(bitmaps[bitmaps.length - 1].y * scale) + bitmaps[0].bitmap.height));
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable for full-page stitching.");
  for (const { bitmap, y } of bitmaps) {
    ctx.drawImage(bitmap, 0, Math.round(y * scale));
    bitmap.close();
  }
  const blob = await canvas.convertToBlob({ type: "image/png" });
  return blobToDataUrl(blob);
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `data:${blob.type};base64,${btoa(binary)}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function extractPage(tabId: number): Promise<ExtractedPagePayload> {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    files: ["assets/content.js"]
  });
  const result = results[0]?.result as ExtractedPagePayload | undefined;
  if (!result) throw new Error("Unable to extract page content from this tab.");
  return result;
}

function explainRestrictedPage(message: string): string {
  if (/Cannot access|chrome:|extensions gallery|Cannot load/i.test(message)) {
    return "Chrome does not allow PageBrine to capture browser-internal pages. Try a normal webpage.";
  }
  return message;
}
