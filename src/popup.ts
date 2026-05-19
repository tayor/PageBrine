import { groupByUrl, loadCachedIndex } from "./shared/archive";
import { getArchiveHandle, saveArchiveHandle, verifyPermission } from "./shared/folderHandleStore";
import { loadSettings, saveSettings } from "./shared/settings";

const savePageButton = must<HTMLButtonElement>("savePageButton");
const openArchiveButton = must<HTMLButtonElement>("openArchiveButton");
const currentHistoryButton = must<HTMLButtonElement>("currentHistoryButton");
const settingsButton = must<HTMLButtonElement>("settingsButton");
const sidepanelButton = must<HTMLButtonElement>("sidepanelButton");
const chooseFolderButton = must<HTMLButtonElement>("chooseFolderButton");
const statusText = must<HTMLElement>("statusText");
const currentTitle = must<HTMLElement>("currentTitle");
const currentDomain = must<HTMLElement>("currentDomain");
const folderName = must<HTMLElement>("folderName");
const lastSaved = must<HTMLElement>("lastSaved");
const captureCount = must<HTMLElement>("captureCount");
const historyCount = must<HTMLElement>("historyCount");

void init();

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTitle.textContent = tab?.title || "Current page";
  currentDomain.textContent = tab?.url ? new URL(tab.url).hostname : "Ready to save";

  const settings = await loadSettings();
  const handle = await getArchiveHandle();
  if (handle) {
    const permission = await verifyPermission(handle, false, false);
    await saveSettings({ archiveFolderName: handle.name, folderPermission: permission });
    folderName.textContent = handle.name;
  } else {
    folderName.textContent = settings.archiveFolderName || "Downloads/PageBrine Archive";
    chooseFolderButton.textContent = "Change folder";
  }

  const cachedIndex = await loadCachedIndex();
  const index = cachedIndex;
  captureCount.textContent = `${index.documents.length} page${index.documents.length === 1 ? "" : "s"}`;
  lastSaved.textContent = index.documents[0] ? new Date(index.documents[0].capturedAt).toLocaleString() : "No captures yet";
  if (tab?.url) {
    const normalized = stripHash(tab.url);
    const versions = groupByUrl(index.documents).find((group) => stripHash(group.normalizedUrl) === normalized)?.captures.length || 0;
    historyCount.textContent = `${versions} version${versions === 1 ? "" : "s"}`;
  }
}

savePageButton.addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.windowId) return setStatus("No active tab found.", true);
  savePageButton.disabled = true;
  setStatus("Capturing current page...");
  try {
    const response = await chrome.runtime.sendMessage({ type: "capture-current-tab", tabId: tab.id, windowId: tab.windowId });
    if (response?.ok) {
      setStatus(response.warnings?.length ? `Saved with warning: ${response.warnings[0]}` : "Saved under Downloads/PageBrine Archive.");
      await init();
    } else {
      setStatus(response?.error || "Capture failed.", true);
    }
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "Capture failed.", true);
  } finally {
    savePageButton.disabled = false;
  }
});

openArchiveButton.addEventListener("click", () => chrome.runtime.sendMessage({ type: "open-library" }));
settingsButton.addEventListener("click", () => chrome.runtime.sendMessage({ type: "open-settings" }));
currentHistoryButton.addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const target = chrome.runtime.getURL(`library.html?url=${encodeURIComponent(tab?.url || "")}`);
  await chrome.tabs.create({ url: target });
});
sidepanelButton.addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.windowId) await chrome.sidePanel?.open({ windowId: tab.windowId });
});

chooseFolderButton.addEventListener("click", async () => {
  if (!("showDirectoryPicker" in window)) {
    setStatus("This browser does not support the File System Access API.", true);
    return;
  }
  try {
    const handle = await window.showDirectoryPicker?.({ mode: "readwrite" });
    if (!handle) return;
    const permission = await verifyPermission(handle);
    if (permission !== "granted") return setStatus("Folder permission was not granted.", true);
    await saveArchiveHandle(handle);
    await saveSettings({ archiveFolderName: handle.name, folderPermission: permission });
    folderName.textContent = handle.name;
    setStatus("Archive folder ready. Files stay on your device.");
  } catch (error) {
    if (isAbortError(error)) return;
    setStatus(error instanceof Error ? error.message : "Unable to choose archive folder.", true);
  }
});

function setStatus(message: string, error = false) {
  statusText.textContent = message;
  statusText.style.color = error ? "#c73638" : "#2a6d36";
}

function must<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id}`);
  return element as T;
}

function stripHash(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.hash = "";
    if (parsed.pathname.endsWith("/") && parsed.pathname !== "/") parsed.pathname = parsed.pathname.slice(0, -1);
    return parsed.toString();
  } catch {
    return url;
  }
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}
