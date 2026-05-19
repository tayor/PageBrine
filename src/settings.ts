import { emptyIndex, loadCachedIndex, rebuildIndex, saveCachedIndex } from "./shared/archive";
import { getArchiveHandle, saveArchiveHandle, verifyPermission } from "./shared/folderHandleStore";
import { clearSessionPassphrase, setSessionPassphrase } from "./shared/sessionPassphrase";
import { loadSettings, saveSettings } from "./shared/settings";
import type { SettingsState } from "./shared/types";

const chooseFolderButton = must<HTMLButtonElement>("chooseFolderButton");
const privacyStatus = must<HTMLElement>("privacyStatus");
const screenshotMode = must<HTMLSelectElement>("screenshotMode");
const assetCapture = must<HTMLSelectElement>("assetCapture");
const ocrMode = must<HTMLSelectElement>("ocrMode");
const encryptionMode = must<HTMLSelectElement>("encryptionMode");
const sessionPassphrase = must<HTMLInputElement>("sessionPassphrase");
const savePassphraseButton = must<HTMLButtonElement>("savePassphraseButton");
const clearPassphraseButton = must<HTMLButtonElement>("clearPassphraseButton");
const rebuildIndexButton = must<HTMLButtonElement>("rebuildIndexButton");
const clearIndexButton = must<HTMLButtonElement>("clearIndexButton");
const settingsLibraryCount = must<HTMLElement>("settingsLibraryCount");
const settingsAllCount = must<HTMLElement>("settingsAllCount");
const settingsFavoriteCount = must<HTMLElement>("settingsFavoriteCount");
const settingsDomainList = must<HTMLElement>("settingsDomainList");
const settingsTagList = must<HTMLElement>("settingsTagList");
const settingsCollectionList = must<HTMLElement>("settingsCollectionList");


void init();

async function init() {
  const settings = await loadSettings();
  screenshotMode.value = settings.screenshotMode;
  assetCapture.value = settings.assetCapture;
  ocrMode.value = settings.ocrMode;
  encryptionMode.value = settings.encryption.enabled ? "local" : "off";
  await refreshFolderStatus();
  await refreshArchiveSummary();
}

chooseFolderButton.addEventListener("click", async () => {
  if (!("showDirectoryPicker" in window)) {
    privacyStatus.textContent = "This browser does not support the File System Access API.";
    return;
  }
  try {
    const handle = await window.showDirectoryPicker?.({ mode: "readwrite" });
    if (!handle) return;
    const permission = await verifyPermission(handle);
    if (permission !== "granted") {
      privacyStatus.textContent = "Folder permission was not granted.";
      return;
    }
    await saveArchiveHandle(handle);
    await saveSettings({ archiveFolderName: handle.name, folderPermission: permission });
    privacyStatus.textContent = `Archive folder ready: ${handle.name}`;
    await refreshArchiveSummary();
  } catch (error) {
    if (isAbortError(error)) return;
    privacyStatus.textContent = error instanceof Error ? error.message : "Unable to choose archive folder.";
  }
});

[screenshotMode, assetCapture, ocrMode, encryptionMode].forEach((control) => {
  control.addEventListener("input", async () => {
    const patch: Partial<SettingsState> = {
      screenshotMode: screenshotMode.value as SettingsState["screenshotMode"],
      assetCapture: assetCapture.value as SettingsState["assetCapture"],
      ocrMode: ocrMode.value as SettingsState["ocrMode"],
      encryption:
        encryptionMode.value === "local"
          ? { enabled: true, algorithm: "AES-GCM", kdf: "PBKDF2", iterations: 210000 }
          : { enabled: false, algorithm: "none", kdf: "none" }
    };
    await saveSettings(patch);
  });
});

rebuildIndexButton.addEventListener("click", async () => {
  const handle = await getArchiveHandle();
  if (!handle || (await verifyPermission(handle, false)) !== "granted") {
    privacyStatus.textContent = "Choose an archive folder before rebuilding the index.";
    return;
  }
  const index = await rebuildIndex(handle);
  privacyStatus.textContent = `Rescanned archive and rebuilt local index with ${index.documents.length} captures.`;
  await refreshArchiveSummary();
});


savePassphraseButton.addEventListener("click", async () => {
  if (!sessionPassphrase.value) {
    privacyStatus.textContent = "Enter a session passphrase before enabling encrypted captures.";
    return;
  }
  await setSessionPassphrase(sessionPassphrase.value);
  sessionPassphrase.value = "";
  privacyStatus.textContent = "Session passphrase set. It is stored only in Chrome session storage.";
});

clearPassphraseButton.addEventListener("click", async () => {
  await clearSessionPassphrase();
  privacyStatus.textContent = "Session passphrase cleared.";
});

clearIndexButton.addEventListener("click", async () => {
  await saveCachedIndex(emptyIndex());
  privacyStatus.textContent = "Local index cache cleared. Archive files were not deleted.";
  await refreshArchiveSummary();
});

async function refreshFolderStatus() {
  const handle = await getArchiveHandle();
  if (!handle) {
    privacyStatus.textContent = "No archive folder selected. Files will stay local after you choose a folder.";
    return;
  }
  const permission = await verifyPermission(handle, false, false);
  await saveSettings({ archiveFolderName: handle.name, folderPermission: permission });
  privacyStatus.textContent = `Archive folder: ${handle.name}. Permission: ${permission}.`;
}

async function refreshArchiveSummary() {
  const [index, settings, handle] = await Promise.all([loadCachedIndex(), loadSettings(), getArchiveHandle()]);
  settingsLibraryCount.textContent = String(index.documents.length);
  settingsAllCount.textContent = String(index.documents.length);
  settingsFavoriteCount.textContent = String(index.documents.filter((doc) => doc.favorite).length);
  settingsDomainList.innerHTML = renderFacetRows(counts(index.documents.map((doc) => doc.domain)), "globe");
  settingsTagList.innerHTML = renderFacetRows(counts(index.documents.flatMap((doc) => doc.tags)), "tag");
  settingsCollectionList.innerHTML = index.collections
    .map((collection) => `<span>${icon("folder")}<span>${escapeHtml(collection.name)}</span><b>${index.documents.filter((doc) => doc.collectionIds.includes(collection.id)).length}</b></span>`)
    .join("");

}

function renderFacetRows(rows: Array<[string, number]>, iconName: string): string {
  return rows.map(([name, count]) => `<span>${icon(iconName)}<span>${escapeHtml(name)}</span><b>${count}</b></span>`).join("");
}

function counts(values: string[]): Array<[string, number]> {
  const map = new Map<string, number>();
  for (const value of values.filter(Boolean)) map.set(value, (map.get(value) || 0) + 1);
  return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
}

function icon(name: string): string {
  const paths: Record<string, string> = {
    folder: '<path d="M3.5 7.5h6l2 2h9v9.5a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5v-11Z"/><path d="M3.5 7.5V5A1.5 1.5 0 0 1 5 3.5h4l2 2h8a1.5 1.5 0 0 1 1.5 1.5v2.5"/>',
    globe: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16"/><path d="M12 4a12 12 0 0 1 0 16"/><path d="M12 4a12 12 0 0 0 0 16"/>',
    tag: '<path d="m20 13-7 7-9-9V4h7l9 9Z"/><path d="M7.5 7.5h.01"/>'
  };
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${paths[name] || ""}</svg>`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char] || char);
}

function must<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id}`);
  return element as T;
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}
